#!/usr/bin/env bash
# Speedy Bites split apps — end-to-end /actions + static-route test
# (PGlite, OWNER_PIN=1234). Assumes a FRESH database (PGlite dir khaali).
# Usage: bash tools/e2e-split-test.sh [base_url]  (default http://localhost:3100)
set -u
BASE="${1:-http://localhost:3100}"
JAR=/tmp/sb-split-cookies.txt
: > "$JAR"
PASS=0; FAIL=0
call() { # call <label> <action> <json-args> [expect-substring] [cookie-jar-flag]
  local label="$1" action="$2" args="$3" expect="${4:-}" jar="${5:-}"
  local out
  if [ "$jar" = "jar" ]; then
    out=$(curl -s -b "$JAR" -c "$JAR" -X POST "$BASE/actions" -H 'content-type: application/json' -d "{\"action\":\"$action\",\"args\":$args}")
  else
    out=$(curl -s -X POST "$BASE/actions" -H 'content-type: application/json' -d "{\"action\":\"$action\",\"args\":$args}")
  fi
  if [ -n "$expect" ]; then
    if echo "$out" | grep -qF "$expect"; then PASS=$((PASS+1)); echo "PASS  $label";
    else FAIL=$((FAIL+1)); echo "FAIL  $label (expected '$expect') -> $out"; fi
  else
    echo "INFO  $label -> $out" | head -c 300; echo
  fi
}
call_absent() { # call_absent <label> <action> <json-args> <must-NOT-appear> [jar]
  local label="$1" action="$2" args="$3" absent="$4" jar="${5:-}"
  local out
  if [ "$jar" = "jar" ]; then
    out=$(curl -s -b "$JAR" -c "$JAR" -X POST "$BASE/actions" -H 'content-type: application/json' -d "{\"action\":\"$action\",\"args\":$args}")
  else
    out=$(curl -s -X POST "$BASE/actions" -H 'content-type: application/json' -d "{\"action\":\"$action\",\"args\":$args}")
  fi
  if echo "$out" | grep -qF "$absent"; then FAIL=$((FAIL+1)); echo "FAIL  $label (must NOT contain '$absent') -> $out";
  else PASS=$((PASS+1)); echo "PASS  $label"; fi
}
get_check() { # get_check <label> <path> <expect-substring>
  local label="$1" path="$2" expect="$3"
  local out code
  out=$(curl -s -w "\n%{http_code}" "$BASE$path")
  code=$(echo "$out" | tail -1)
  if [ "$code" = "200" ] && echo "$out" | grep -qF "$expect"; then PASS=$((PASS+1)); echo "PASS  $label";
  else FAIL=$((FAIL+1)); echo "FAIL  $label (HTTP $code, expected '$expect') -> $(echo "$out" | head -c 200)"; fi
}
get_absent() { # get_absent <label> <path> <must-NOT-appear>
  local label="$1" path="$2" absent="$3"
  local out
  out=$(curl -s "$BASE$path")
  if echo "$out" | grep -qF "$absent"; then FAIL=$((FAIL+1)); echo "FAIL  $label (must NOT contain '$absent')";
  else PASS=$((PASS+1)); echo "PASS  $label"; fi
}

echo "== static routes: 4 apps + chooser root =="
get_check "GET /customer/ title" "/customer/" "Speedy Bites — Customer"
get_check "GET /rider/ title" "/rider/" "Speedy Bites — Rider"
get_check "GET /vendor/ title" "/vendor/" "Speedy Bites — Vendor"
get_check "GET /owner/ title" "/owner/" "Speedy Bites — Owner"
get_check "GET / chooser title" "/" "Speedy Bites — DHA Lahore"
get_absent "GET / chooser is NOT customer app" "/" "Speedy Bites — Customer"
get_absent "GET / chooser is NOT owner app" "/" "Speedy Bites — Owner"
get_check "GET /customer/ bundle" "/customer/" "assets/index-"
get_check "GET /owner/ bundle" "/owner/" "assets/index-"
get_check "GET /customer/manifest" "/customer/manifest-customer.webmanifest" '"id": "/customer/"'
get_check "GET /rider/manifest" "/rider/manifest-rider.webmanifest" '"id": "/rider/"'
get_check "GET /vendor/manifest" "/vendor/manifest-vendor.webmanifest" '"id": "/vendor/"'
get_check "GET /owner/manifest" "/owner/manifest-owner.webmanifest" '"id": "/owner/"'
get_check "GET /customer/sw" "/customer/sw-customer.js" "skipWaiting"
get_check "GET /rider/sw" "/rider/sw-rider.js" "skipWaiting"
get_check "GET /vendor/sw" "/vendor/sw-vendor.js" "skipWaiting"
get_check "GET /owner/sw" "/owner/sw-owner.js" "skipWaiting"

echo "== PWA: alag brand rang, icons, service worker (2026-12-03) =="
# Har app ka apna rang: Customer hara, Rider narangi, Vendor neela, Owner
# surkh-narangi (#e8400c, purani root app ka rang — tabdeel nahi hua).
# Manifest theme_color chaaron mein alag + served index.html ke light
# theme-color meta se match; background_color bhi chaaron mein alag.
for spec in "customer:#16a34a" "rider:#ea580c" "vendor:#1d4ed8" "owner:#e8400c"; do
  app="${spec%%:*}"; want="${spec##*:}"
  man=$(curl -s "$BASE/$app/manifest-$app.webmanifest")
  theme=$(echo "$man" | sed -n 's/.*"theme_color": *"\([^"]*\)".*/\1/p')
  bg=$(echo "$man" | sed -n 's/.*"background_color": *"\([^"]*\)".*/\1/p')
  if [ "$theme" = "$want" ]; then PASS=$((PASS+1)); echo "PASS  manifest $app theme_color $theme";
  else FAIL=$((FAIL+1)); echo "FAIL  manifest $app theme_color '$theme' (expected $want)"; fi
  html=$(curl -s "$BASE/$app/")
  if echo "$html" | grep -qF "<meta name=\"theme-color\" media=\"(prefers-color-scheme: light)\" content=\"$want\""; then
    PASS=$((PASS+1)); echo "PASS  index.html $app light theme-color meta $want"
  else FAIL=$((FAIL+1)); echo "FAIL  index.html $app light theme-color meta is not $want"; fi
  # Built CSS mein bhi wahi accent hona chahiye (rebuild ne theme uthaya ho).
  cssfile=$(echo "$html" | grep -o '\./assets/[^"]*\.css' | head -1 | sed 's|^\./||')
  css=$(curl -s "$BASE/$app/$cssfile")
  if echo "$css" | grep -qF -- "--accent:$want"; then PASS=$((PASS+1)); echo "PASS  built CSS $app accent $want";
  else FAIL=$((FAIL+1)); echo "FAIL  built CSS $app mein --accent:$want nahi mila"; fi
  eval "THEME_$app=\"$theme\"; BG_$app=\"$bg\""
  # Icons: serve hon + sahi dimensions (file(1) se).
  for ispec in "icon-192.png:192 x 192" "icon-512.png:512 x 512" "icon-maskable-512.png:512 x 512"; do
    f="${ispec%%:*}"; dim="${ispec##*:}"
    curl -s -o /tmp/sb-icon-$app.png "$BASE/$app/icons/$f"
    info=$(file -b /tmp/sb-icon-$app.png 2>/dev/null || echo "file(1) nahi mila")
    if echo "$info" | grep -qF "PNG image data, $dim"; then PASS=$((PASS+1)); echo "PASS  icon $app/$f $dim";
    else FAIL=$((FAIL+1)); echo "FAIL  icon $app/$f -> $info (expected PNG $dim)"; fi
  done
  # Icon ka background usi app ke rang ka ho (corner pixel == accent).
  if command -v python3 >/dev/null 2>&1; then
    corner=$(python3 -c "from PIL import Image; im=Image.open('/tmp/sb-icon-$app.png').convert('RGB'); print('#%02x%02x%02x' % im.getpixel((5,5)))" 2>/dev/null || echo "?")
    if [ "$corner" = "$want" ]; then PASS=$((PASS+1)); echo "PASS  icon $app background $corner";
    else FAIL=$((FAIL+1)); echo "FAIL  icon $app background '$corner' (expected $want)"; fi
  else echo "INFO  python3 nahi mila — icon background colour check skipped"; fi
  # SW sahi JS content-type ke saath serve ho.
  ctype=$(curl -s -o /dev/null -w "%{http_code} %{content_type}" "$BASE/$app/sw-$app.js")
  if echo "$ctype" | grep -q "^200 text/javascript"; then PASS=$((PASS+1)); echo "PASS  SW $app serve ($ctype)";
  else FAIL=$((FAIL+1)); echo "FAIL  SW $app serve -> $ctype (expected 200 text/javascript)"; fi
  # STATIC manifest link (2026-12-03 fix): served index.html mein link
  # HTML bytes mein hona chahiye — Chrome manifest ko parse-time par
  # dhoondta hai; sirf main.tsx ki runtime injection mobile Chrome par
  # beforeinstallprompt se pehle nahi pahunchti thi, is liye phone par
  # Install button/menu kabhi nahi aaya.
  if echo "$html" | grep -qF "<link rel=\"manifest\" href=\"/$app/manifest-$app.webmanifest\""; then
    PASS=$((PASS+1)); echo "PASS  index.html $app static manifest link"
  else FAIL=$((FAIL+1)); echo "FAIL  index.html $app mein static manifest link nahi mila"; fi
  # Built JS bundle mein SW registration ABSOLUTE path se ho (document
  # .baseURI par bharosa nahi — SPA fallback kisi bhi /<app>/... route par
  # index.html de sakta hai) + apple-touch-icon asset serve ho.
  jsfile=$(echo "$html" | grep -o '\./assets/[^"]*\.js' | head -1 | sed 's|^\./||')
  jsbundle=$(curl -s "$BASE/$app/$jsfile")
  if echo "$jsbundle" | grep -qF "/$app/sw-$app.js"; then
    PASS=$((PASS+1)); echo "PASS  bundle $app SW absolute path /$app/sw-$app.js"
  else FAIL=$((FAIL+1)); echo "FAIL  bundle $app mein absolute SW path nahi mila"; fi
  iconasset=$(echo "$jsbundle" | grep -o 'assets/icon-192-[^"]*\.png' | head -1)
  if [ -n "$iconasset" ]; then
    icode=$(curl -s -o /dev/null -w "%{http_code}" "$BASE/$app/$iconasset")
    if [ "$icode" = "200" ]; then PASS=$((PASS+1)); echo "PASS  apple-touch-icon asset $app/$iconasset 200";
    else FAIL=$((FAIL+1)); echo "FAIL  apple-touch-icon asset $app/$iconasset -> HTTP $icode"; fi
  else FAIL=$((FAIL+1)); echo "FAIL  bundle $app mein icon-192 asset nahi mila"; fi
done
if [ "$THEME_customer" != "$THEME_rider" ] && [ "$THEME_rider" != "$THEME_vendor" ] && [ "$THEME_vendor" != "$THEME_owner" ] && [ "$THEME_customer" != "$THEME_vendor" ] && [ "$THEME_customer" != "$THEME_owner" ] && [ "$THEME_rider" != "$THEME_owner" ]; then
  PASS=$((PASS+1)); echo "PASS  manifest theme_color chaaron mein alag ($THEME_customer / $THEME_rider / $THEME_vendor / $THEME_owner)"
else FAIL=$((FAIL+1)); echo "FAIL  manifest theme_color alag nahi: $THEME_customer / $THEME_rider / $THEME_vendor / $THEME_owner"; fi
if [ "$BG_customer" != "$BG_rider" ] && [ "$BG_rider" != "$BG_vendor" ] && [ "$BG_vendor" != "$BG_owner" ] && [ "$BG_customer" != "$BG_vendor" ] && [ "$BG_customer" != "$BG_owner" ] && [ "$BG_rider" != "$BG_owner" ]; then
  PASS=$((PASS+1)); echo "PASS  manifest background_color chaaron mein alag ($BG_customer / $BG_rider / $BG_vendor / $BG_owner)"
else FAIL=$((FAIL+1)); echo "FAIL  manifest background_color alag nahi: $BG_customer / $BG_rider / $BG_vendor / $BG_owner"; fi

echo "== scopes disjoint + chooser (2026-12-03 scope fix) =="
# Har app ka manifest scope/start_url/id usi app ke route se match kare;
# chaaron scopes alag hon aur koi scope doosri app ke start_url ka prefix
# na ho — warna Chrome aik installed app ke andar doosri ka link khol de ga
# (pehle root / ka scope / sab kuch capture kar leta tha).
for app in customer rider vendor owner; do
  man=$(curl -s "$BASE/$app/manifest-$app.webmanifest")
  scope=$(echo "$man" | sed -n 's/.*"scope": *"\([^"]*\)".*/\1/p')
  start=$(echo "$man" | sed -n 's/.*"start_url": *"\([^"]*\)".*/\1/p')
  mid=$(echo "$man" | sed -n 's/.*"id": *"\([^"]*\)".*/\1/p')
  if [ "$scope" = "/$app/" ] && [ "$start" = "/$app/" ] && [ "$mid" = "/$app/" ]; then
    PASS=$((PASS+1)); echo "PASS  manifest $app scope/start_url/id /$app/"
  else
    FAIL=$((FAIL+1)); echo "FAIL  manifest $app scope='$scope' start_url='$start' id='$mid' (expected /$app/)"
  fi
  eval "SCOPE_$app=\"$scope\"; START_$app=\"$start\""
done
overlap=0
for a in customer rider vendor owner; do
  for b in customer rider vendor owner; do
    [ "$a" = "$b" ] && continue
    eval "sa=\$SCOPE_$a; sb=\$START_$b"
    case "$sb" in "$sa"*) overlap=1; echo "FAIL  scope /$a/ ($sa) overlaps start_url /$b/ ($sb)";; esac
  done
done
if [ "$overlap" = 0 ]; then PASS=$((PASS+1)); echo "PASS  scopes disjoint — koi scope doosri app ke start_url ka prefix nahi";
else FAIL=$((FAIL+1)); echo "FAIL  scopes overlap karte hain"; fi
# Root / chooser hai: chaaron apps ke links hon, manifest link NA ho.
for app in customer rider vendor owner; do
  get_check "GET / chooser link /$app/" "/" "href=\"/$app/\""
done
get_absent "GET / chooser mein manifest link nahi" "/" 'rel="manifest"'
get_absent "GET / chooser mein serviceWorker nahi" "/" 'serviceWorker'
# Purani root PWA files ab 404 (root par koi manifest/sw nahi).
for p in /manifest.webmanifest /sw.js; do
  code=$(curl -s -o /dev/null -w "%{http_code}" "$BASE$p")
  if [ "$code" = "404" ]; then PASS=$((PASS+1)); echo "PASS  GET $p -> 404";
  else FAIL=$((FAIL+1)); echo "FAIL  GET $p -> HTTP $code (expected 404)"; fi
done

echo "== browser-resolution regression (blank-page bug 2026-12-03) =="
# Asal wajah: /customer (baghair trailing slash) par browser index.html ke
# RELATIVE "./assets/x.js" ko /assets/x.js resolve karta hai — root bundle
# nahi milta, SPA fallback HTML de deta hai, JS parse fail -> BILKUL KHAALI
# safha. Is liye: (1) bare /<app> -> 301 /<app>/, (2) /<app>/actions kaam
# kare, (3) ghalat /assets/<app-bundle> par 404 aaye (HTML masking nahi).
for app in customer rider vendor owner; do
  code=$(curl -s -o /dev/null -w "%{http_code}" "$BASE/$app")
  loc=$(curl -s -o /dev/null -w "%{redirect_url}" "$BASE/$app")
  if [ "$code" = "301" ] && [ "$loc" = "$BASE/$app/" ]; then PASS=$((PASS+1)); echo "PASS  GET /$app -> 301 /$app/";
  else FAIL=$((FAIL+1)); echo "FAIL  GET /$app (HTTP $code, loc '$loc', expected 301 to $BASE/$app/)"; fi
  # Browser jaisi resolution: /<app>/ HTML se ./assets/<js|css> nikalo,
  # /<app>/ ke against resolve kar ke fetch karo — 200 + sahi content-type.
  html=$(curl -s "$BASE/$app/")
  jsfile=$(echo "$html" | grep -o '\./assets/[^"]*\.js' | head -1 | sed 's|^\./||')
  cssfile=$(echo "$html" | grep -o '\./assets/[^"]*\.css' | head -1 | sed 's|^\./||')
  for f in "$jsfile" "$cssfile"; do
    [ -z "$f" ] && { FAIL=$((FAIL+1)); echo "FAIL  /$app/ HTML mein $f nahi mila"; continue; }
    ctype=$(curl -s -o /dev/null -w "%{http_code} %{content_type}" "$BASE/$app/$f")
    case "$f" in
      *.js) want="text/javascript" ;;
      *.css) want="text/css" ;;
    esac
    if echo "$ctype" | grep -q "^200 $want"; then PASS=$((PASS+1)); echo "PASS  browser-resolved /$app/$f ($ctype)";
    else FAIL=$((FAIL+1)); echo "FAIL  browser-resolved /$app/$f -> $ctype (expected 200 $want)"; fi
  done
  # Ghalat root /assets/<app-bundle> par 404 (HTML masking band).
  code=$(curl -s -o /dev/null -w "%{http_code}" "$BASE/assets/$(basename "$jsfile")")
  if [ "$code" = "404" ]; then PASS=$((PASS+1)); echo "PASS  GET /assets/$(basename "$jsfile") -> 404";
  else FAIL=$((FAIL+1)); echo "FAIL  GET /assets/$(basename "$jsfile") -> HTTP $code (expected 404)"; fi
  # Split-app actions endpoint (SDK "./actions" -> /<app>/actions).
  out=$(curl -s -X POST "$BASE/$app/actions" -H 'content-type: application/json' -d '{"action":"getCatalog","args":{}}')
  if echo "$out" | grep -qF '"restaurants":[]'; then PASS=$((PASS+1)); echo "PASS  POST /$app/actions getCatalog";
  else FAIL=$((FAIL+1)); echo "FAIL  POST /$app/actions getCatalog -> $out"; fi
done

echo "== owner login + restaurants with vendor PIN =="
call "verifyOwnerPin right" verifyOwnerPin '{"pin":"1234"}' '"ok":true' jar
call "addRestaurant R1 phone+PIN" addRestaurant '{"name":"Test Biryani House","area":"DHA Lahore","cuisine":"Desi","phone":"03001112222","vendor_pin":"4321"}' '"id":1' jar
call "addRestaurant R2 phone+PIN" addRestaurant '{"name":"Test Pizza Point","area":"DHA Lahore","cuisine":"Fast Food","phone":"03003334444","vendor_pin":"9999"}' '"id":2' jar
call "addRestaurant bad PIN rejected" addRestaurant '{"name":"Bad PIN Shop","phone":"03005556666","vendor_pin":"12"}' '4–10 digits' jar
code=$(curl -s -o /tmp/sb-split-body.txt -w "%{http_code}" -X POST "$BASE/actions" -H 'content-type: application/json' -d '{"action":"setVendorPin","args":{"restaurant_id":1,"pin":"5555"}}')
echo "INFO  setVendorPin anon -> HTTP $code $(cat /tmp/sb-split-body.txt)"
[ "$code" = "403" ] && PASS=$((PASS+1)) || FAIL=$((FAIL+1))
call "setVendorPin R1 -> 5555 (owner)" setVendorPin '{"restaurant_id":1,"pin":"5555"}' '"ok":true' jar

echo "== vendor login =="
call "vendorLogin old PIN fails" vendorLogin '{"phone":"03001112222","pin":"4321"}' 'PIN ghalat hai'
call "vendorLogin new PIN ok" vendorLogin '{"phone":"03001112222","pin":"5555"}' '"restaurant_id":1'
call "vendorLogin name" vendorLogin '{"phone":"03001112222","pin":"5555"}' 'Test Biryani House'
call "vendorLogin wrong PIN" vendorLogin '{"phone":"03001112222","pin":"0000"}' 'PIN ghalat hai'
call "vendorLogin unknown phone" vendorLogin '{"phone":"03009998888","pin":"5555"}' 'koi restaurant nahi mila'

echo "== vendor menu =="
call "vendorMenu R1 empty" vendorMenu '{"restaurant_id":1,"pin":"5555"}' '"items":[]'
call "vendorAddMenuItem R1 Biryani" vendorAddMenuItem '{"restaurant_id":1,"pin":"5555","name":"Chicken Biryani","description":"Masala biryani","price":400}' '"id":1'
call "vendorAddMenuItem R2 Pizza" vendorAddMenuItem '{"restaurant_id":2,"pin":"9999","name":"Chicken Pizza","description":"Cheesy pizza","price":800}' '"id":2'
call "vendorAddMenuItem cross-restaurant fails" vendorAddMenuItem '{"restaurant_id":2,"pin":"5555","name":"Sneaky Dish","price":100}' 'PIN ghalat hai'
call "vendorMenu R1 has Biryani" vendorMenu '{"restaurant_id":1,"pin":"5555"}' 'Chicken Biryani'
call_absent "vendorMenu R1 has NO Pizza" vendorMenu '{"restaurant_id":1,"pin":"5555"}' 'Chicken Pizza'
call "vendorSetMenuItemPrice 400->450" vendorSetMenuItemPrice '{"restaurant_id":1,"pin":"5555","item_id":1,"price":450}' '"ok":true'
call "vendorMenu price 450" vendorMenu '{"restaurant_id":1,"pin":"5555"}' '"price":450'
call "vendorSetMenuItemPrice cross fails" vendorSetMenuItemPrice '{"restaurant_id":1,"pin":"5555","item_id":2,"price":100}' 'aap ke restaurant ki nahi hai'
call "vendorSetMenuItemAvailable false" vendorSetMenuItemAvailable '{"restaurant_id":1,"pin":"5555","item_id":1,"available":false}' '"ok":true'
call "vendorMenu available false" vendorMenu '{"restaurant_id":1,"pin":"5555"}' '"available":false'
call "vendorSetMenuItemAvailable true" vendorSetMenuItemAvailable '{"restaurant_id":1,"pin":"5555","item_id":1,"available":true}' '"ok":true'

echo "== customer order flow (both restaurants) =="
call "placeOrder R1 2x Biryani total 1116" placeOrder '{"customer_name":"Ahmed Test","customer_phone":"03001234567","address":"DHA Phase 5, House 12","area":"DHA Lahore","restaurant_id":1,"items":[{"menu_item_id":1,"qty":2}]}' '"total":1116'
call "placeOrder R2 1x Pizza total 1011" placeOrder '{"customer_name":"Sara Test","customer_phone":"03007654321","address":"DHA Phase 5, House 9","area":"DHA Lahore","restaurant_id":2,"items":[{"menu_item_id":2,"qty":1}]}' '"total":1011'
call "trackOrders Ahmed" trackOrders '{"phone":"03001234567"}' 'Ahmed Test'
call "getCatalog shows vendor phone (business number)" getCatalog '{}' '03001112222'
call_absent "getCatalog hides vendor PIN" getCatalog '{}' '5555'

echo "== vendor orders isolation + ready status =="
call "vendorOrders R1 has Ahmed" vendorOrders '{"restaurant_id":1,"pin":"5555"}' 'Ahmed Test'
call_absent "vendorOrders R1 hides Sara (R2)" vendorOrders '{"restaurant_id":1,"pin":"5555"}' 'Sara Test'
call "vendorOrders R2 has Sara" vendorOrders '{"restaurant_id":2,"pin":"9999"}' 'Sara Test'
call_absent "vendorOrders R2 hides Ahmed (R1)" vendorOrders '{"restaurant_id":2,"pin":"9999"}' 'Ahmed Test'
call "vendorSetOrderStatus accepted" vendorSetOrderStatus '{"restaurant_id":1,"pin":"5555","order_id":1,"status":"accepted"}' '"ok":true'
call "vendorSetOrderStatus preparing" vendorSetOrderStatus '{"restaurant_id":1,"pin":"5555","order_id":1,"status":"preparing"}' '"ok":true'
call "vendorSetOrderStatus ready" vendorSetOrderStatus '{"restaurant_id":1,"pin":"5555","order_id":1,"status":"ready"}' '"ok":true'
call "trackOrders shows ready" trackOrders '{"phone":"03001234567"}' '"status":"ready"'
call "vendorSetOrderStatus cross fails" vendorSetOrderStatus '{"restaurant_id":1,"pin":"5555","order_id":2,"status":"accepted"}' 'aap ke restaurant ka nahi hai'
call "vendorSales R1" vendorSales '{"restaurant_id":1,"pin":"5555"}' '"today_orders":1'
call "vendorSales R1 revenue 0 before delivery" vendorSales '{"restaurant_id":1,"pin":"5555"}' '"total_revenue":0'
call "vendorSales R1 active 1" vendorSales '{"restaurant_id":1,"pin":"5555"}' '"active_orders":1'
call "vendorSales R2 revenue 0 before delivery" vendorSales '{"restaurant_id":2,"pin":"9999"}' '"total_revenue":0'
call "vendorDeleteMenuItem R1 Biryani" vendorDeleteMenuItem '{"restaurant_id":1,"pin":"5555","item_id":1}' '"ok":true'
call_absent "vendorMenu R1 Biryani gone" vendorMenu '{"restaurant_id":1,"pin":"5555"}' 'Chicken Biryani'

echo "== rider flow =="
call "registerRider Bilal" registerRider '{"name":"Bilal Rider","phone":"03009876543","vehicle":"Bike","area":"DHA Lahore"}' '"id":1'
call "setRiderStatus approve" setRiderStatus '{"rider_id":1,"status":"approved"}' '"ok":true' jar
call "riderOrders empty before assign" riderOrders '{"phone":"03009876543"}' '"orders":[]'
call "assignRider order 1" assignRider '{"order_id":1,"rider_id":1}' '"ok":true' jar
call "riderOrders has ready order" riderOrders '{"phone":"03009876543"}' '"status":"ready"'
call "setOrderStatus order 1 delivered (owner)" setOrderStatus '{"order_id":1,"status":"delivered"}' '"ok":true' jar
call "riderDashboard pending 1116" riderDashboard '{"phone":"03009876543"}' '"pending_cash":1116'
call "riderDashboard earnings 100" riderDashboard '{"phone":"03009876543"}' '"earnings":100'
call "riderDashboard not blocked" riderDashboard '{"phone":"03009876543"}' '"blocked":false'
call "submitSettlement jazzcash 1116" submitSettlement '{"rider_id":1,"method":"jazzcash","txn_id":"TXN123","amount":1116}' '"id":1'
call "confirmSettlement" confirmSettlement '{"settlement_id":1}' '"ok":true' jar
call "riderDashboard pending 0 after settlement" riderDashboard '{"phone":"03009876543"}' '"pending_cash":0'
call "vendorSales R1 delivered 1" vendorSales '{"restaurant_id":1,"pin":"5555"}' '"today_delivered":1'
call "vendorSales R1 revenue 1116 after delivery" vendorSales '{"restaurant_id":1,"pin":"5555"}' '"total_revenue":1116'
call "vendorSales R1 today revenue 1116" vendorSales '{"restaurant_id":1,"pin":"5555"}' '"today_revenue":1116'

echo "== foodpanda CORE: deals, options, reviews, fee breakdown (2026-12-03) =="
call "addRestaurant R3 deal+voucher" addRestaurant '{"name":"Deal Diner","area":"DHA Lahore","cuisine":"Fast Food","phone":"03005556666","vendor_pin":"1111","discount_percent":15,"voucher_code":"DEAL15","delivery_time_min":15,"delivery_time_max":25,"lat":31.5,"lng":74.35}' '"id":3' jar
call "getCatalog R3 discount" getCatalog '{}' '"discount_percent":15' jar
call "getCatalog R3 voucher" getCatalog '{}' '"voucher_code":"DEAL15"' jar
call "vendorAddMenuItem R3 with options" vendorAddMenuItem '{"restaurant_id":3,"pin":"1111","name":"Deal Burger","description":"Cheesy","price":1000,"category":"Burgers","options":[{"group":"Spicy","required":true,"choices":[{"name":"Mild","price":0},{"name":"Hot","price":50}]}]}' '"id":3'
call "vendorMenu R3 options" vendorMenu '{"restaurant_id":3,"pin":"1111"}' '"group":"Spicy"'
call "vendorMenu R3 category" vendorMenu '{"restaurant_id":3,"pin":"1111"}' '"category":"Burgers"'
call "getReviews R3 empty" getReviews '{"restaurant_id":3}' '"reviews":[]'
call "addReview R3" addReview '{"restaurant_id":3,"reviewer_name":"Sara Test","rating":4,"comment":"Acha khana tha!"}' '"id":1'
call "getReviews R3 has review" getReviews '{"restaurant_id":3}' 'Acha khana tha!'
call "getCatalog R3 rating after review" getCatalog '{}' '"rating":4' jar
call "getCatalog R3 review_count after review" getCatalog '{}' '"review_count":1' jar
call "placeOrder R3 missing required option fails" placeOrder '{"customer_name":"Sara Test","customer_phone":"03007654321","address":"DHA Phase 5, House 9","area":"DHA Lahore","restaurant_id":3,"items":[{"menu_item_id":3,"qty":1}]}' 'chunna zaroori hai'
call "placeOrder R3 with options" placeOrder '{"customer_name":"Sara Test","customer_phone":"03007654321","address":"DHA Phase 5, House 9","area":"DHA Lahore","restaurant_id":3,"items":[{"menu_item_id":3,"qty":1,"options":[{"group":"Spicy","choice":"Hot"}]}],"cutlery":false}' '"order_id":3'
call "trackOrders R3 total 1109" trackOrders '{"phone":"03007654321"}' '"total":1109'
call "trackOrders R3 vat 46" trackOrders '{"phone":"03007654321"}' '"vat":46'
call "trackOrders R3 discount 157" trackOrders '{"phone":"03007654321"}' '"discount_amount":157'
call "trackOrders R3 cutlery false" trackOrders '{"phone":"03007654321"}' '"cutlery":false'
call "trackOrders R3 option choice" trackOrders '{"phone":"03007654321"}' '"choice":"Hot"'

echo "== summary: PASS=$PASS FAIL=$FAIL =="
[ "$FAIL" = "0" ]
