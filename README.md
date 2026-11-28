# Smart QR Ordering System
Flow: QR scan -> menu -> order (pay now or at table) -> STAFF confirms -> KITCHEN prepares -> READY -> STAFF serves. Customer can Call Waiter and place more orders anytime.
Run: node server.js   (Node 18+, no npm install)
- Customer (one QR per table): http://HOST/?t=TABLE_NUMBER
- Staff:   http://HOST/staff#staff123     - Kitchen: http://HOST/kitchen#staff123
- Change key: STAFF_KEY=yourkey node server.js     - Edit menu: menu.json
- Orders are saved in data.json.
BEFORE GOING LIVE: "Pay now" is a DEMO (instantly marks paid). Integrate Razorpay/UPI, mark paid only from the gateway webhook, then run with DEMO_PAY=0. Host on an internet server (VPS/Render) with HTTPS.
