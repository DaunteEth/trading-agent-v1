import json
import urllib.request
import os

url = os.environ.get('CONVEX_URL')
convex_key = os.environ.get('CONVEX_DEPLOYMENT')
if not url or not convex_key:
    raise SystemExit('Missing Convex env vars')
endpoint = f"{url}/api/runQuery"
headers = {"Content-Type": "application/json"}


def call(function: str, args: dict):
    payload = json.dumps({
        "deploymentName": convex_key,
        "function": function,
        "args": args,
    }).encode()
    req = urllib.request.Request(endpoint, data=payload, headers=headers)
    with urllib.request.urlopen(req, timeout=10) as resp:
        return json.loads(resp.read().decode())

if __name__ == "__main__":
    trades = call("trades:getRecentTrades", {"limit": 200})
    pnl = sum(t.get('realizedPnl') or 0 for t in trades)
    print("Recent trades", len(trades), "Realized PnL", pnl)
    state = call("botState:getLatest", {})
    print("Bot state balance", state.get('balance'), "equity", state.get('equity'))
