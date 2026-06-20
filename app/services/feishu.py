import httpx
import time
import json
from datetime import date
from app.core.config import get_settings
from app.services.technicals import TechnicalSnapshot, compute_distribution_days

settings = get_settings()
BASE = "https://open.feishu.cn/open-apis"


class FeishuClient:
    def __init__(self):
        self.app_id = settings.feishu_app_id
        self.app_secret = settings.feishu_app_secret
        self.client = httpx.AsyncClient(timeout=15)
        self._token: str | None = None
        self._token_expires: float = 0

    async def get_token(self) -> str:
        if self._token and time.time() < self._token_expires - 60:
            return self._token
        r = await self.client.post(
            f"{BASE}/auth/v3/tenant_access_token/internal",
            json={"app_id": self.app_id, "app_secret": self.app_secret},
        )
        r.raise_for_status()
        data = r.json()
        if data.get("code") != 0:
            raise RuntimeError(f"飞书 token 获取失败: {data}")
        self._token = data["tenant_access_token"]
        self._token_expires = time.time() + data.get("expire", 7200)
        return self._token

    async def _auth_headers(self) -> dict:
        token = await self.get_token()
        return {"Authorization": f"Bearer {token}", "Content-Type": "application/json"}

    async def list_chats(self) -> list[dict]:
        headers = await self._auth_headers()
        r = await self.client.get(f"{BASE}/im/v1/chats", headers=headers, params={"page_size": 50})
        r.raise_for_status()
        return r.json().get("data", {}).get("items", [])

    async def send_text(self, chat_id: str, text: str) -> bool:
        headers = await self._auth_headers()
        r = await self.client.post(
            f"{BASE}/im/v1/messages",
            headers=headers,
            params={"receive_id_type": "chat_id"},
            json={"receive_id": chat_id, "msg_type": "text", "content": json.dumps({"text": text})},
        )
        if not r.is_success:
            raise RuntimeError(f"飞书 HTTP {r.status_code}: {r.text}")
        return r.json().get("code") == 0

    async def send_card(self, chat_id: str, card: dict) -> bool:
        headers = await self._auth_headers()
        r = await self.client.post(
            f"{BASE}/im/v1/messages",
            headers=headers,
            params={"receive_id_type": "chat_id"},
            json={"receive_id": chat_id, "msg_type": "interactive", "content": json.dumps(card)},
        )
        if not r.is_success:
            raise RuntimeError(f"飞书 HTTP {r.status_code}: {r.text}")
        resp = r.json()
        if resp.get("code") != 0:
            raise RuntimeError(f"飞书发送失败 code={resp.get('code')}: {resp.get('msg')}")
        return True

    async def send_daily_report(
        self,
        chat_id: str,
        report_data: list[dict],          # 每只票的聚合数据
        market_status: dict,
        spy_bars: list[dict],
    ) -> bool:
        card = self._build_report_card(report_data, market_status, spy_bars)
        return await self.send_card(chat_id, card)

    def _build_report_card(
        self,
        report_data: list[dict],
        market_status: dict,
        spy_bars: list[dict],
    ) -> dict:
        today = date.today().strftime("%Y-%m-%d")
        dist_days = compute_distribution_days(spy_bars)

        spy_chg = market_status.get("SPY", {}).get("todaysChangePerc", 0)
        qqq_chg = market_status.get("QQQ", {}).get("todaysChangePerc", 0)
        spy_close = market_status.get("SPY", {}).get("close", 0)
        qqq_close = market_status.get("QQQ", {}).get("close", 0)

        if dist_days >= 5:
            mkt_text, mkt_color = "⚠️ 分布日过多 — 警戒", "red"
        elif dist_days >= 3:
            mkt_text, mkt_color = "🟡 上涨趋势受压", "yellow"
        else:
            mkt_text, mkt_color = "🟢 确认上涨趋势", "green"

        elements = []

        # ── 大盘区块 ──
        elements.append({
            "tag": "div",
            "text": {"tag": "lark_md", "content": (
                f"**🌍 大盘环境** · {today}\n"
                f"SPY ${spy_close} {_fmt_chg(spy_chg)} | QQQ ${qqq_close} {_fmt_chg(qqq_chg)}\n"
                f"趋势：{mkt_text}（分布日 {dist_days}/5 | 建议：{'控制仓位' if dist_days >= 5 else '正常操作'}）"
            )},
        })
        elements.append({"tag": "hr"})

        # ── P0/P1 预警汇总 ──
        all_alerts = []
        for d in report_data:
            for a in d.get("alerts", []):
                if a["priority"] in ("P0", "P1"):
                    all_alerts.append(f"{a['emoji']} **[{a['priority']}] {d['ticker']}** {a['title']} — {a['detail']}")

        if all_alerts:
            elements.append({
                "tag": "div",
                "text": {"tag": "lark_md", "content": "**🔔 今日预警**\n" + "\n".join(all_alerts[:8])},
            })
            elements.append({"tag": "hr"})

        # ── 按综合评分排序的标的 ──
        sorted_data = sorted(report_data, key=lambda d: d.get("composite_score", 0), reverse=True)

        for d in sorted_data:
            snap = d["snap"]
            sentiment = d.get("sentiment")
            options = d.get("options")
            pattern = d.get("pattern")
            composite = d.get("composite_score", 0)
            composite_grade = d.get("composite_grade", "—")

            trend_icon = {"STRONG": "🟢", "HEALTHY": "🔵", "WEAK": "🟡", "BROKEN": "🔴"}[snap.trend_status]
            sentiment_icon = "🟢" if (sentiment or 0) >= 0.2 else "🔴" if (sentiment or 0) <= -0.2 else "⚪"
            vol_note = f"⚡ {snap.volume_ratio:.1f}x" if snap.volume_ratio and snap.volume_ratio >= 2 else ""

            lines = [
                f"**{snap.ticker}** {trend_icon} | 综合 **{composite}/100 {composite_grade}** | {_fmt_chg(snap.change_pct)} {vol_note}",
                f"收盘 **${snap.close}** | RS {snap.rs_rating or '—'} | 距52周高 {snap.pct_from_52w_high:.1f}%",
                f"MA50 {snap.ma50 or '—'} | EMA21偏离 {d.get('ema21_dist', '—')}%",
            ]

            # 情绪 + 期权行
            extra = []
            if sentiment is not None:
                extra.append(f"情绪 {sentiment_icon} {sentiment:+.2f}")
            if options and options.get("put_call_volume_ratio") is not None:
                pcr = options["put_call_volume_ratio"]
                pcr_icon = "🟢" if pcr < 0.8 else "🔴" if pcr > 1.3 else "⚪"
                extra.append(f"P/C {pcr_icon} {pcr:.2f}")
            if options and options.get("atm_iv") is not None:
                extra.append(f"IV {options['atm_iv']}%")
            if extra:
                lines.append(" | ".join(extra))

            # 形态
            if pattern and pattern.get("found"):
                lines.append(f"📐 **{pattern['label']}** {pattern.get('quality','')} | {pattern.get('pivot_label', '')}")

            # 策略
            lines.append(f"策略：{d.get('strategy_label', '—')} → {d.get('strategy_suggestion', '—')[:40]}")

            elements.append({"tag": "div", "text": {"tag": "lark_md", "content": "\n".join(lines)}})
            elements.append({"tag": "hr"})

        elements.append({
            "tag": "note",
            "elements": [{"tag": "plain_text", "content": f"Watchlist Monitor v2 · {today} · Phase 1-3"}],
        })

        return {
            "config": {"wide_screen_mode": True},
            "header": {
                "title": {"tag": "plain_text", "content": f"📋 每日 Watchlist 简报 {today}"},
                "template": mkt_color,
            },
            "elements": elements,
        }

    async def send_alert(self, chat_id: str, ticker: str, alert_type: str, detail: str, priority: str = "P1") -> bool:
        icon = "🔴" if priority == "P0" else "🟡"
        return await self.send_text(chat_id, f"{icon} [{priority}] {ticker} {alert_type}\n{detail}")

    async def close(self):
        await self.client.aclose()


def _fmt_chg(chg: float) -> str:
    return f"{'+' if chg >= 0 else ''}{chg:.2f}%"
