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
call "placeOrder total 1500" placeOrder '{"customer_name":"Ahmed Test","customer_phone":"03001234567","address":"DHA Phase 5, House 12","area":"DHA Lahore","restaurant_id":1,"items":[{"menu_item_id":1,"qty":2},{"menu_item_id":2,"qty":1}]}' '"total":1500' jar
call "trackOrders" trackOrders '{"phone":"03001234567"}' 'Ahmed Test'
call "registerRider" registerRider '{"name":"Bilal Rider","phone":"03009876543","vehicle":"Bike","area":"DHA Lahore"}' '"id":1'
call "listRiders" listRiders '{}' 'Bilal Rider' jar
call "setRiderStatus approve" setRiderStatus '{"rider_id":1,"status":"approved"}' '"ok":true' jar
call "assignRider" assignRider '{"order_id":1,"rider_id":1}' '"ok":true' jar
for s in accepted preparing on_the_way delivered; do
  call "setOrderStatus $s" setOrderStatus "{\"order_id\":1,\"status\":\"$s\"}" '"ok":true' jar
done
call "listOrders delivered" listOrders '{"limit":100}' '"delivered":1' jar
call "listOrders revenue 1500" listOrders '{"limit":100}' '"revenue_today":1500' jar
call "trackOrders delivered" trackOrders '{"phone":"03001234567"}' '"status":"delivered"'
call "applyBusinessSettings" applyBusinessSettings '{}' '"ok":true' jar
echo "== validation / errors =="
call "bad phone validation" placeOrder '{"customer_name":"X","customer_phone":"12","address":"DHA Phase 5","restaurant_id":1,"items":[{"menu_item_id":1,"qty":1}]}' 'invalid args'
call "unknown action" nope '{}' 'Unknown action'
echo
echo "PASS=$PASS FAIL=$FAIL"
[ "$FAIL" = "0" ]
