#!/usr/bin/env bash
# Speedy Bites standalone — end-to-end /actions test (PGlite, OWNER_PIN=1234).
# Usage: bash tools/e2e-test.sh [base_url]  (default http://localhost:3100)
set -u
BASE="${1:-http://localhost:3100}"
JAR=/tmp/sb-cookies.txt
: > "$JAR"
PASS=0; FAIL=0
call() { # call <label> <action> <json-args> [expect-substring] [cookie-jar-flag]
  local label="$1" action="$2" args="$3" expect="${4:-}" jar="${5:-}"
  local out code
  if [ "$jar" = "jar" ]; then
    out=$(curl -s -b "$JAR" -c "$JAR" -X POST "$BASE/actions" -H 'content-type: application/json' -d "{\"action\":\"$action\",\"args\":$args}")
  else
    out=$(curl -s -X POST "$BASE/actions" -H 'content-type: application/json' -d "{\"action\":\"$action\",\"args\":$args}")
  fi
  if [ -n "$expect" ]; then
    if echo "$out" | grep -qF "$expect"; then PASS=$((PASS+1)); echo "PASS  $label -> $out" | head -c 300; echo;
    else FAIL=$((FAIL+1)); echo "FAIL  $label (expected '$expect') -> $out"; fi
  else
    echo "INFO  $label -> $out" | head -c 300; echo
  fi
}
echo "== public actions =="
call "getCatalog empty" getCatalog '{}' '"restaurants":[]'
call "placeOrder no restaurant" placeOrder '{"customer_name":"Test","customer_phone":"03001234567","address":"DHA Phase 5, Lahore","restaurant_id":1,"items":[{"menu_item_id":1,"qty":1}]}' 'Restaurant nahi mila'
call "ownerStatus anon" ownerStatus '{}' '"authenticated":false'
code=$(curl -s -o /tmp/sb-body.txt -w "%{http_code}" -X POST "$BASE/actions" -H 'content-type: application/json' -d '{"action":"listOrders","args":{}}')
echo "INFO  listOrders anon -> HTTP $code $(cat /tmp/sb-body.txt)"
[ "$code" = "403" ] && PASS=$((PASS+1)) || FAIL=$((FAIL+1))
echo "== owner PIN =="
call "verifyOwnerPin wrong" verifyOwnerPin '{"pin":"0000"}' '"ok":false'
call "verifyOwnerPin right" verifyOwnerPin '{"pin":"1234"}' '"ok":true' jar
call "ownerStatus authed" ownerStatus '{}' '"authenticated":true' jar
echo "== owner flows (cookie) =="
call "addRestaurant" addRestaurant '{"name":"Test Biryani House","area":"DHA Lahore","cuisine":"Desi","delivery_fee":150,"min_order":0}' '"id":1' jar
call "addMenuItem Biryani" addMenuItem '{"restaurant_id":1,"name":"Chicken Biryani","description":"Masala biryani","price":400}' '"id":1' jar
call "addMenuItem Zinger" addMenuItem '{"restaurant_id":1,"name":"Zinger Burger","description":"Crispy zinger","price":550}' '"id":2' jar
call "getCatalog filled" getCatalog '{}' 'Test Biryani House' jar
echo "== customer order =="
call "placeOrder" placeOrder '{"customer_name":"Ahmed Test","customer_phone":"03001234567","address":"DHA Phase 5, House 12","area":"DHA Lahore","restaurant_id":1,"items":[{"menu_item_id":1,"qty":2},{"menu_item_id":2,"qty":1}],"note":"No onion"}' '"order_id":1' jar
call "placeOrder total 1589" placeOrder '{"customer_name":"Ahmed Test","customer_phone":"03001234567","address":"DHA Phase 5, House 12","area":"DHA Lahore","restaurant_id":1,"items":[{"menu_item_id":1,"qty":2},{"menu_item_id":2,"qty":1}]}' '"total":1589' jar
call "trackOrders" trackOrders '{"phone":"03001234567"}' 'Ahmed Test'
call "registerRider" registerRider '{"name":"Bilal Rider","phone":"03009876543","vehicle":"Bike","area":"DHA Lahore"}' '"id":1'
call "listRiders" listRiders '{}' 'Bilal Rider' jar
call "setRiderStatus approve" setRiderStatus '{"rider_id":1,"status":"approved"}' '"ok":true' jar
call "assignRider" assignRider '{"order_id":1,"rider_id":1}' '"ok":true' jar
for s in accepted preparing on_the_way delivered; do
  call "setOrderStatus $s" setOrderStatus "{\"order_id\":1,\"status\":\"$s\"}" '"ok":true' jar
done
call "listOrders delivered" listOrders '{"limit":100}' '"delivered":1' jar
call "listOrders revenue 1589" listOrders '{"limit":100}' '"revenue_today":1589' jar
call "trackOrders delivered" trackOrders '{"phone":"03001234567"}' '"status":"delivered"'
call "applyBusinessSettings" applyBusinessSettings '{}' '"ok":true' jar
echo "== part 2: rider cash, 5000 limit, settlement, online payment =="
call "riderDashboard pending 1589" riderDashboard '{"phone":"03009876543"}' '"pending_cash":1589'
call "riderDashboard earnings 100" riderDashboard '{"phone":"03009876543"}' '"earnings":100'
call "riderDashboard not blocked" riderDashboard '{"phone":"03009876543"}' '"blocked":false'
call "listRiders pending cash" listRiders '{}' '"pending_cash":1589' jar
call "placeOrder online no txn" placeOrder '{"customer_name":"Ahmed Test","customer_phone":"03001234567","address":"DHA Phase 5, House 12","area":"DHA Lahore","restaurant_id":1,"items":[{"menu_item_id":1,"qty":1}],"payment_method":"online","payment_txn_id":""}' 'transaction ID'
call "placeOrder online" placeOrder '{"customer_name":"Ahmed Test","customer_phone":"03001234567","address":"DHA Phase 5, House 12","area":"DHA Lahore","restaurant_id":1,"items":[{"menu_item_id":1,"qty":1}],"payment_method":"online","payment_txn_id":"JC987654"}' '"order_id":3' jar
call "placeOrder online 4 total 591" placeOrder '{"customer_name":"Ahmed Test","customer_phone":"03001234567","address":"DHA Phase 5, House 12","area":"DHA Lahore","restaurant_id":1,"items":[{"menu_item_id":1,"qty":1}],"payment_method":"online","payment_txn_id":"JC987655"}' '"order_id":4' jar
call "trackOrders online total 591" trackOrders '{"phone":"03001234567"}' '"total":591'
call "assignRider order3 online" assignRider '{"order_id":3,"rider_id":1}' '"ok":true' jar
call "setOrderStatus order3 delivered" setOrderStatus '{"order_id":3,"status":"delivered"}' '"ok":true' jar
call "riderDashboard online adds no cash" riderDashboard '{"phone":"03009876543"}' '"pending_cash":1589'
call "riderDashboard earnings 200" riderDashboard '{"phone":"03009876543"}' '"earnings":200'
call "addMenuItem Biryani Platter 5000" addMenuItem '{"restaurant_id":1,"name":"Biryani Platter","description":"Family platter","price":5000}' '"id":3' jar
call "placeOrder COD big" placeOrder '{"customer_name":"Ahmed Test","customer_phone":"03001234567","address":"DHA Phase 5, House 12","area":"DHA Lahore","restaurant_id":1,"items":[{"menu_item_id":3,"qty":1}]}' '"order_id":5' jar
call "assignRider order5" assignRider '{"order_id":5,"rider_id":1}' '"ok":true' jar
call "setOrderStatus order5 delivered" setOrderStatus '{"order_id":5,"status":"delivered"}' '"ok":true' jar
call "riderDashboard pending 7010" riderDashboard '{"phone":"03009876543"}' '"pending_cash":7010'
call "riderDashboard blocked" riderDashboard '{"phone":"03009876543"}' '"blocked":true'
call "placeOrder COD small" placeOrder '{"customer_name":"Ahmed Test","customer_phone":"03001234567","address":"DHA Phase 5, House 12","area":"DHA Lahore","restaurant_id":1,"items":[{"menu_item_id":1,"qty":1}]}' '"order_id":6' jar
call "assignRider blocked by cash limit" assignRider '{"order_id":6,"rider_id":1}' 'limit Rs 5000' jar
call "submitSettlement too much" submitSettlement '{"rider_id":1,"method":"jazzcash","txn_id":"TXN999","amount":99999}' 'zyada nahi ho sakti'
call "submitSettlement" submitSettlement '{"rider_id":1,"method":"jazzcash","txn_id":"TXN12345","amount":7010}' '"id":1'
call "listSettlements pending" listSettlements '{}' 'TXN12345' jar
call "riderDashboard pending before confirm" riderDashboard '{"phone":"03009876543"}' '"pending_cash":7010'
call "confirmSettlement" confirmSettlement '{"settlement_id":1}' '"ok":true' jar
call "riderDashboard pending 0 after confirm" riderDashboard '{"phone":"03009876543"}' '"pending_cash":0'
call "riderDashboard unblocked" riderDashboard '{"phone":"03009876543"}' '"blocked":false'
call "assignRider order6 after settlement" assignRider '{"order_id":6,"rider_id":1}' '"ok":true' jar
call "setOrderStatus order6 delivered" setOrderStatus '{"order_id":6,"status":"delivered"}' '"ok":true' jar
call "riderDashboard pending 591" riderDashboard '{"phone":"03009876543"}' '"pending_cash":591'
call "riderDashboard earnings 400" riderDashboard '{"phone":"03009876543"}' '"earnings":400'
call "listSettlements confirmed" listSettlements '{"status":"confirmed"}' 'TXN12345' jar
call "confirmSettlement twice fails" confirmSettlement '{"settlement_id":1}' 'pehle hi confirm' jar
call "listSettlements anon 403" listSettlements '{}' 'Owner PIN zaroori hai'
echo "== restaurant location + Maps (2026-12-03) =="
call "addRestaurant with address+maps" addRestaurant '{"name":"Lahore Chargha House","area":"DHA Phase 5","cuisine":"BBQ","address":"12-C, Main Boulevard, DHA Phase 5","maps_url":"https://maps.app.goo.gl/test123","delivery_fee":150,"min_order":0}' '"id":2' jar
call "addRestaurant bad maps_url" addRestaurant '{"name":"Bad Maps","area":"DHA","cuisine":"Desi","address":"X","maps_url":"not-a-url"}' 'Google Maps link sahi nahi' jar
call "addRestaurant legacy no address" addRestaurant '{"name":"Old Dhaba","area":"DHA Phase 4","cuisine":"Desi"}' '"id":3' jar
call "getCatalog has address" getCatalog '{}' '"address":"12-C, Main Boulevard, DHA Phase 5"' jar
call "getCatalog has maps_url" getCatalog '{}' '"maps_url":"https://maps.app.goo.gl/test123"' jar
call "getCatalog legacy empty address" getCatalog '{}' '"address":""' jar
call "addMenuItem Chargha" addMenuItem '{"restaurant_id":2,"name":"Chargha","description":"Whole chicken","price":900}' '"id":4' jar
call "placeOrder GPS" placeOrder '{"customer_name":"Ahmed Test","customer_phone":"03001234567","address":"House 12, Street 3, Phase 5","area":"DHA Lahore","customer_lat":31.5204,"customer_lng":74.3587,"restaurant_id":2,"items":[{"menu_item_id":4,"qty":1}]}' '"order_id":7' jar
call "assignRider order7" assignRider '{"order_id":7,"rider_id":1}' '"ok":true' jar
call "riderOrders has customer phone" riderOrders '{"phone":"03009876543"}' '"customer_phone":"03001234567"'
call "riderOrders has GPS lat" riderOrders '{"phone":"03009876543"}' '"customer_lat":31.5204'
call "riderOrders has GPS lng" riderOrders '{"phone":"03009876543"}' '"customer_lng":74.3587'
call "riderOrders has restaurant address" riderOrders '{"phone":"03009876543"}' '"restaurant_address":"12-C, Main Boulevard, DHA Phase 5"'
call "riderOrders has restaurant maps_url" riderOrders '{"phone":"03009876543"}' '"restaurant_maps_url":"https://maps.app.goo.gl/test123"'
call "placeOrder no GPS" placeOrder '{"customer_name":"Ahmed Test","customer_phone":"03001234567","address":"House 12, Street 3, Phase 5","area":"DHA Lahore","restaurant_id":2,"items":[{"menu_item_id":4,"qty":1}]}' '"order_id":8' jar
call "assignRider order8" assignRider '{"order_id":8,"rider_id":1}' '"ok":true' jar
call "riderOrders no-GPS lat null" riderOrders '{"phone":"03009876543"}' '"customer_lat":null'
call "riderOrders unknown rider" riderOrders '{"phone":"03000000000"}' 'koi rider registration nahi'
echo "== foodpanda CORE: deals, options, reviews, fee breakdown (2026-12-03) =="
call "addRestaurant deal+voucher+coords" addRestaurant '{"name":"Deal Diner","area":"DHA Lahore","cuisine":"Fast Food","delivery_fee":150,"min_order":0,"discount_percent":10,"voucher_code":"DEAL10","delivery_time_min":20,"delivery_time_max":30,"lat":31.5,"lng":74.35}' '"id":4' jar
call "getCatalog deal fields" getCatalog '{}' '"discount_percent":10' jar
call "getCatalog voucher" getCatalog '{}' '"voucher_code":"DEAL10"' jar
call "getCatalog delivery time" getCatalog '{}' '"delivery_time_min":20' jar
call "getCatalog lat" getCatalog '{}' '"lat":31.5' jar
call "addMenuItem with category+options" addMenuItem '{"restaurant_id":4,"name":"Deal Burger","description":"Cheesy burger","price":1000,"category":"Burgers","options":[{"group":"Spicy","required":true,"choices":[{"name":"Mild","price":0},{"name":"Hot","price":50}]},{"group":"Cheese","required":false,"choices":[{"name":"Extra Cheese","price":80}]}]}' '"id":5' jar
call "getCatalog item category" getCatalog '{}' '"category":"Burgers"' jar
call "getCatalog item options" getCatalog '{}' '"group":"Spicy"' jar
call "getReviews empty" getReviews '{"restaurant_id":4}' '"reviews":[]'
call "addReview" addReview '{"restaurant_id":4,"reviewer_name":"Ahmed Test","rating":5,"comment":"Biryani zabardast thi!"}' '"id":1'
call "getReviews has review" getReviews '{"restaurant_id":4}' 'Biryani zabardast thi!'
call "getCatalog rating after review" getCatalog '{}' '"rating":5' jar
call "getCatalog review_count after review" getCatalog '{}' '"review_count":1' jar
call "placeOrder missing required option fails" placeOrder '{"customer_name":"Ahmed Test","customer_phone":"03001234567","address":"DHA Phase 5, House 12","area":"DHA Lahore","restaurant_id":4,"items":[{"menu_item_id":5,"qty":1}]}' 'chunna zaroori hai' jar
call "placeOrder with options+deal" placeOrder '{"customer_name":"Ahmed Test","customer_phone":"03001234567","address":"DHA Phase 5, House 12","area":"DHA Lahore","restaurant_id":4,"items":[{"menu_item_id":5,"qty":1,"options":[{"group":"Spicy","choice":"Hot"}],"instructions":"Extra ketchup","if_unavailable":"call"}],"cutlery":false}' '"order_id":9' jar
call "trackOrders options total 1163" trackOrders '{"phone":"03001234567"}' '"total":1163'
call "trackOrders platform fee 20" trackOrders '{"phone":"03001234567"}' '"platform_fee":20'
call "trackOrders vat 48" trackOrders '{"phone":"03001234567"}' '"vat":48'
call "trackOrders discount 105" trackOrders '{"phone":"03001234567"}' '"discount_amount":105'
call "trackOrders cutlery false" trackOrders '{"phone":"03001234567"}' '"cutlery":false'
call "trackOrders option choice" trackOrders '{"phone":"03001234567"}' '"choice":"Hot"'
call "trackOrders instructions" trackOrders '{"phone":"03001234567"}' '"instructions":"Extra ketchup"'
call "addMenuItem plain fries" addMenuItem '{"restaurant_id":4,"name":"Fries","description":"Crispy fries","price":500,"category":"Sides"}' '"id":6' jar
call "placeOrder plain no options" placeOrder '{"customer_name":"Ahmed Test","customer_phone":"03001234567","address":"DHA Phase 5, House 12","area":"DHA Lahore","restaurant_id":4,"items":[{"menu_item_id":6,"qty":1}]}' '"order_id":10' jar
call "trackOrders plain total 644" trackOrders '{"phone":"03001234567"}' '"total":644'
call "setItemOptions owner" setItemOptions '{"item_id":6,"options":[{"group":"Size","required":true,"choices":[{"name":"Regular","price":0},{"name":"Large","price":100}]}]}' '"ok":true' jar
call "getCatalog setItemOptions visible" getCatalog '{}' '"group":"Size"' jar
call "setItemOptions anon 403" setItemOptions '{"item_id":6,"options":[]}' 'Owner PIN zaroori hai'
echo "== client bundle carries new UI strings =="
# Full app (Order + Mera Order + Rider + Owner tabs) ab /owner/ par hai —
# is liye UI strings owner bundle mein dhoondo (client-dist-owner), na ke
# purani root client-dist/ mein (2026-12-03 scope fix).
for s in "Maps par rasta dekho" "Customer tak rasta" "Meri location use karo" "google.com/maps/dir" "google.com/maps/search" "tel:" "Mere orders"; do
  if grep -qF "$s" ~/workspace/goals/speedy-bites-hosting/deploy/client-dist-owner/assets/*.js; then PASS=$((PASS+1)); echo "PASS  bundle contains '$s'";
  else FAIL=$((FAIL+1)); echo "FAIL  bundle missing '$s'"; fi
done
# Customer app bundle (client-dist-customer) — Foodpanda-style CORE strings.
for s in "Review payment and address" "Cutlery" "Platform Fee" "Customers kya kehte hain" "Search in menu" "Customise" "Available deals" "Ratings 4+"; do
  if grep -qF "$s" ~/workspace/goals/speedy-bites-hosting/deploy/client-dist-customer/assets/*.js; then PASS=$((PASS+1)); echo "PASS  customer bundle contains '$s'";
  else FAIL=$((FAIL+1)); echo "FAIL  customer bundle missing '$s'"; fi
done
echo "== validation / errors =="
call "bad phone validation" placeOrder '{"customer_name":"X","customer_phone":"12","address":"DHA Phase 5","restaurant_id":1,"items":[{"menu_item_id":1,"qty":1}]}' 'invalid args'
call "unknown action" nope '{}' 'Unknown action'
echo
echo "PASS=$PASS FAIL=$FAIL"
[ "$FAIL" = "0" ]
