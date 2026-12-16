# Project Progress

- [ ] 0.1
- [x] 0.2
	- Files: backend config, middleware, health route/controller, server, package manifest, and health test.
	- Decisions: validate MONGODB_URI and JWT_SECRET before startup; connect MongoDB before listening; return 503 when health is requested without a database connection.
	- Validation: backend tests pass. Live health request awaits real MongoDB credentials/service in backend/.env.
- [x] 0.3
	- Files: frontend Next.js App Router skeleton, Tailwind setup, Redux Toolkit provider/store, Axios API client, local API URL, and placeholder pages for all requested routes.
	- Decisions: frontend API base URL defaults to http://localhost:5000/api; shared placeholder component keeps routes empty until their modules are built.
	- Validation: frontend production build passes; all 23 requested routes returned HTTP 200 with rendered page content from the dev server.
- [ ] 0.4
- [x] 0.4a UI notes
	- Files: `docs/UI-NOTES.md`.
	- Decisions: Documented the supplied design summary; exact color hex values and a numeric spacing scale remain unspecified. `ui-reference/` was unavailable.
	- Validation: Confirmed the notes are under 120 lines and contain visual guidance only; no automated test applies to this documentation-only step.
- [x] 0.4b Layout
	- Files: Shared responsive app shell, nine route-aware sidebar menus, user menu, and reusable Button, Input, Select, Modal, Card, Table, and Badge components under `frontend/src/components/`.
	- Decisions: Keep `/login` outside the workspace shell; sidebar destinations point to existing routes; mobile navigation uses a drawer.
	- Validation: `npm.cmd --prefix frontend run build` passes; browser checks confirmed desktop/mobile navigation behavior. Dev server runs at `http://localhost:3001` because port 3000 was occupied.
- [ ] 1.1
- [x] 1.1a Models stock
	- Files: Mongoose models for users, roles, categories, brands, units, products, price history, warehouse stocks, stock movements, goods receives, stock transfers, stock adjustments, and stock counts; model tests.
	- Decisions: Product margin is calculated and rounded to 2 decimals; MRP cannot be below vendor price; vendor-owned products require a vendor; commission and online listing default off; stock documents use blueprint workflow statuses and movement types.
	- Validation: Backend Jest suite passes (2 suites, 6 tests).
- [x] 1.1b Models sales vendors
	- Files: Order, return, vendor, vendor ledger, vendor statement, shareholder, wallet log, wallet audit log, and discount log models; model registration and validation tests.
	- Decisions: Orders use the blueprint POS fields and payment/status enums; vendor statements follow Draft/Approved/Paid; wallet and discount records capture the specified member, payment, and approval events.
	- Validation: Full backend Jest suite passes (3 suites, 10 tests).
- [x] 1.1c Models and seed
	- Files: Shift, employee, salary sheet, salary advance, expense category, expense, settings, and audit log models; idempotent role/default seeder and `seed:roles` script; model and seeder tests.
	- Decisions: Salary sheets calculate rounded payroll totals and lock after payment; settings default to 5% shareholder discount, VAT off, commission off, and vendor wallet payout off; seeding requires `SUPER_ADMIN_PASSWORD` and a test-named database.
	- Validation: Seeded `purebazarv1_test` (6 roles, 7 units, 4 categories, 1 settings document, 1 Super Admin); all backend tests pass (5 suites, 16 tests).
- [x] 1.2 Middleware and validator
	- Files: JWT authentication and role/permission authorization middleware, express-validator request helper, consistent central error responses, and middleware integration tests.
	- Decisions: Authentication reloads active users with their current role; role permissions are checked at request time and `*` grants all permissions.
	- Validation: Full backend Jest suite passes (6 suites, 20 tests).
- [x] 1.3 Auth endpoints and frontend login
	- Files: Auth login/me/logout routes and controller, JWT bearer auth with audit events, endpoint integration tests, Redux Toolkit auth slice, API token header management, and responsive login page.
	- Files: Added the useAuth hook, session restoration through /auth/me, protected routes, permission-filtered navigation, and sign-out controls; completed the API-backed role and user screens with administration tabs.
	- Decisions: Keep the short-lived JWT in sessionStorage across reloads; use the backend role permissions for menu and route visibility, and restrict role administration to Super Admin.
	- Validation: Backend tests pass (7 suites, 23 tests); frontend production build passes. Playwright browser flow verified sign-in, sign-out, session restore, live role/user API pages, route denial, and 9 Super Admin menus versus 2 cashier menus.
- [x] 1.4 Users and roles management
	- Files: Super Admin-only users/roles CRUD APIs with input validation, hashed passwords, audit events, integration tests, and API-backed frontend management pages; grouped role-permission controls, safe presets, sensitive-access warnings, and a backend permission allowlist.
	- Decisions: Protect the Super Admin role from modification/deletion; prevent deleting assigned roles and the signed-in user; expose user records without password hashes; preserve established permission keys and reject unsupported or duplicate permission values.
	- Validation: Focused role/user API tests pass (1 suite, 10 tests), including permission saving and validation; frontend production build passes.
- [x] 1.4c Complete permission modules
	- Files: Added Dashboard, Reports, Shareholders, and HR & Employees permission groups; role-creation dashboard default; backend shareholder-write allowlist; additive, idempotent role-permission migration and tests.
	- Decisions: Always include `dashboard:read` when creating a role; preserve existing grants during migration while adding dashboard access to every role and the missing module permissions for built-in roles.
	- Validation: Focused role, seeder, and migration tests pass (3 suites, 16 tests); frontend production build passes; migration updated 3 of 8 roles in `purebazarv1_test`, then reran with 0 updates.
- [x] 1.4a Settings API
	- Files: Super Admin-only settings and filtered audit-log APIs, settings validation/model constraints, and integration/model tests.
	- Decisions: Settings updates are whitelisted and audited with before/after snapshots; vendor terms versions are append-only; Probashi exposes status only, never credentials; vendor settlement supports one or two cycles with matching unique cut-off dates.
	- Validation: Full backend Jest suite passes (9 suites, 35 tests).
- [x] 1.4b Settings screens
	- Files: API-backed Settings screen with grouped controls for all settings fields; Reports > Audit Trail screen with user, action/area, and date filters, plus structured change details in a modal; service methods and Super Admin navigation guards.
	- Decisions: Receipt, role-discount, and outlet settings are edited with structured controls (role discount table, receipt fields, outlet add/edit/remove list) and serialized back to the same JSON shapes on save; prevent saving defaults if settings fail to load; show only Probashi status, never credentials.
	- Update: Modernized settings page (files: settings-editors.jsx, settings-fields.jsx, settings-form.jsx) with Pure Green #82C341 accents; frontend build passes.
	- Validation: Frontend production build passes; focused settings and audit API tests pass (1 suite, 5 tests); audit detail modal open and close behavior verified in the browser.
	- Update: Audit log details modal is human-readable: the audit-logs API resolves user/product IDs to names (backend/services/auditResolver.js), the modal hides _id/__v, formats ISO dates (e.g. 25 Oct 2026, 07:57 PM) and title-cases labels; resolver unit test added.
- [ ] 2.1
- [x] 2.1a Category brand unit API
	- Files: Inventory CRUD controller/routes, brand logo upload middleware and model fields, server route registration, and inventory API integration tests.
	- Decisions: Category VAT and commission percentages are optional; category commission is always disabled. Brand logos are PNG/JPEG/WebP images up to 2 MB stored on brand records. Keep seeded units available and support manually adding units; prevent deleting categories, brands, or units referenced by products. Audit all writes.
	- Validation: Full backend Jest suite passes (10 suites, 42 tests).
- [x] 2.1b Category brand unit screens
	- Files: API-backed category, brand, and unit screens; reusable inventory master-data table; Quick Add/create-edit modals; inventory API service.
	- Decisions: Respect per-resource read/write permissions; upload optional brand logos as multipart form data and display logo availability without bypassing authenticated logo access.
	- Validation: Frontend production build passes; editor diagnostics report no errors in changed frontend files.
- [ ] 2.2
- [x] 2.2a Products API
	- Files: Product list/detail/create/update API, generated unique barcodes, settings-based margin warnings, price history and audit records, and product model/integration tests.
	- Decisions: Product writes require `products:write`; updates change current product pricing only and do not rewrite sales. Margin warnings compare rounded margin with the configured shareholder discount amount.
	- Validation: Full backend Jest suite passes (11 suites, 47 tests).
- [x] 2.2b Products screens
	- Files: API-backed All Products table and Add New Product form with ownership, pricing, live margin warning, VAT, generated barcode, and category/brand/unit selectors with Quick Add.
	- Decisions: Expose the configured margin-warning percentage with the product list response for matching live UI calculations; vendor-owned entry accepts a vendor record ID because the vendor directory API is not available yet.
	- Validation: Frontend production build passes; product integration tests pass (1 suite, 4 tests); browser verified product form, Quick Add modal, and automatic margin warning.
- [x] 2.2c Product barcode
	- Files: EAN-13 barcode generation/validation, collision-aware barcode-only migration command, and barcode/model tests.
	- Decisions: Numeric 13-digit EAN-13 barcode is the only product identifier. Run the barcode migration explicitly with `--apply` against the intended database.
	- Validation: Full backend Jest suite passes (12 suites, 51 tests).
- [x] 2.2d SKU column (superseded)
	- Files: The temporary SKU column and search were removed in 2.2f.
	- Decisions: Product search matches name and barcode only.
	- Validation: See 2.2f.
- [x] 2.2f Remove SKU
	- Files: Removed SKU from the product model/API/UI, deleted SKU generation and migration behavior, and retained the barcode-only EAN-13 migration.
	- Decisions: No SKU schema field or SKU index remains because no existing code or tests depend on it.
	- Validation: Full backend Jest suite passes (12 suites, 51 tests).
- [ ] 2.3
- [x] 2.3a GRN API
	- Files: Movement-only warehouse stock aggregation, signed stock-movement quantities, transactional Goods Receive approval, vendor-scoped product search, GRN draft/edit/reject/print endpoints, and integration/model tests.
	- Decisions: Merge repeated product lines into one GRN line; add accepted quantities as positive GRN movements only inside the approval transaction; remove the writable WarehouseStock model so stock has a single ledger source.
	- Validation: Full backend Jest suite passes (13 suites, 59 tests); approval rollback, draft isolation, approved-GRN immutability, vendor filtering, printable GRN data, rejected receives, and direct stock-write absence covered.
- [x] 2.3b GRN screens
	- Files: New GRN form, GRN list/approval action, printable GRN view, Central Warehouse stock page, and stock API service; reusable Location model and authenticated locations API; active-vendor lookup for the GRN selector; idempotent Central Warehouse seed and focused tests.
	- Decisions: Use `CENTRAL`/`OUTLET` location types and load the seeded Central Warehouse ID automatically for both GRN creation and warehouse stock; expose vendor labels for historical GRNs while offering active vendors for new receipts.
	- Validation: Frontend production build passes; focused backend tests pass (4 suites, 22 tests) covering locations, GRN/vendor APIs, model validation, and seed data.
	- Fix: GRN vendor lookup now returns `status` and `mobile` (missing status caused "No active vendors"); vendor select replaced by searchable combobox (`vendor-combobox.jsx`) matching name, business name, mobile, member ID.
- [x] 2.3c Company purchase GRN
	- Files: Added Company purchase and Vendor purchase selection to the GRN form, with owner-matched product search and vendor/challan fields required only for vendor receipts; extended GRN integration tests.
	- Decisions: Default new GRNs to Company purchase so company-owned products can be received without a vendor; keep vendor receipts scoped to the selected vendor.
	- Validation: Goods receive integration tests pass (1 suite, 10 tests); frontend production build passes.
- [ ] 2.4
- [x] 2.4a Transfer API
	- Files: Central-to-outlet transfer requests, transactional dispatch/receipt stock movements, discrepancy tracking, per-location role scoping, user location assignment, and transfer integration tests.
	- Decisions: Dispatch deducts actual dispatched quantities; outlet receipt posts actual received quantities. Any difference is recorded on the transfer, with no balancing stock movement.
	- Validation: Full backend Jest suite passes (15 suites, 68 tests); exact transfers preserve total stock after receipt, shortage discrepancy is reconciled against the missing quantity, and cross-outlet reads/unauthorized dispatch are rejected.
- [x] 2.4b Transfer screens
	- Files: API-backed outlet transfer request, warehouse dispatch, and outlet receipt screens; status filtering and badges; transfer service methods and permission-aware navigation; transfer product labels in API responses and location lookup access for transfer readers.
	- Decisions: Keep request, dispatch, and confirmation actions gated by existing permissions; preserve location-scoped transfer lists; let location lookup use either stock-read or transfer-read permission.
	- Validation: Frontend production build passes; focused transfer and authorization tests pass (2 suites, 8 tests).
- [x] UI: Kg/Gram formatting in outlet transfers
	- Files: stock-transfers-page.jsx now shows requested/dispatched/received/difference quantities of gram-based products via formatStockDisplay (e.g. 50000 -> 50 Kg), with a live Kg preview beside gram inputs; transfer API lines now include a read-only isWeightBased flag.
	- Decisions: Stored data, API payloads, and stock movements stay in grams; only presentation is formatted. Transfer tests pass (4 tests).
- [x] 2.4c Central Warehouse seed reliability
	- Files: Idempotent Central Warehouse model upsert used by the default seeder; central-location validation for GRN create/update; Location references for GRN, stock movement, and transfer warehouse fields; seeder, model, and GRN regression tests.
	- Decisions: Keep seed execution explicit and idempotent; only accept existing CENTRAL locations for GRNs so movement-derived warehouse stock always uses the seeded warehouse.
	- Validation: Seeder, model, location, GRN/stock, and outlet transfer tests pass (5 suites, 28 tests).
- [x] 2.4d Fix roles seeder
	- Files: Conflict-free, idempotent role permission updates; idempotent Demo Outlet creation alongside Central Warehouse; repeat-seeding regression test.
	- Decisions: Seed all role permissions via `$addToSet` and initialize only the role name via `$setOnInsert`, avoiding overlapping update paths.
	- Validation: Full backend Jest suite passes (15 suites, 72 tests); the seeder was not run against a database.
- [x] 2.5a Adjustment count API
	- Files: Transactional stock adjustment and count APIs, approval-limit setting/API/UI, adjustment and count audit/movement records, and integration tests.
	- Decisions: Value adjustments at rounded product purchase cost; auto-post at or below the configured limit and require Super Admin approval above it. Stock counts snapshot system quantities and post only the counted difference through an adjustment.
	- Validation: Full backend Jest suite passes (16 suites, 76 tests); frontend production build passes.
- [x] 2.5b Count and labels
	- Files: Stock adjustment and stock count screens; barcode scanner hook; bulk barcode/price label output engine for TSPL and ESC/POS; printable label preview, ESC/POS serial print helper, and output format tests.
	- Decisions: Reuse existing transactional adjustment/count endpoints and their approval workflow; cap each product label batch at 500; provide raw TSPL/ESC/POS exports alongside optional Web Serial printing.
	- Validation: Barcode output tests pass (1 suite, 2 tests); frontend production build passes; editor diagnostics report no errors in changed frontend files.
	- Update: Fix: include unit alongside package size/weight on barcode labels. A bare numeric package tag (e.g. "5") now gets the selected unit appended ("Potato (5 Kg)") in frontend/src/services/barcodeEngine.js, which feeds the preview, TSPL and ESC/POS; tags with their own unit text are kept as typed. Tests extended (5 pass).
- [x] 2.5c Searchable picker and reason check
	- Files: Server-searched, barcode-scannable stock adjustment picker; location-aware stock results; mode-based positive quantities; reason/mode API validation and integration tests.
	- Decisions: Reuse the stock product search endpoint and barcode scanner hook; cap adjustment search at 10 results; enforce location stock and reason compatibility on the server.
	- Validation: Full backend tests pass (17 suites, 81 tests); frontend production build passes.
- [x] 2.5d Fix remove stock check
	- Files: Cast product IDs to ObjectIds when matching stock movement aggregates; added removal-boundary and stock-addition API regression tests.
	- Decisions: Keep frontend quantities positive and apply the mode sign once in the API; compare removals against movement-derived stock at the selected location.
	- Validation: Full backend Jest suite passes (17 suites, 85 tests).
- [x] 2.5h Searchable picker for transfers
	- Files: Replaced the transfer product dropdown with barcode scanning and server-side product search; added Central Warehouse stock display and request quantity limits; enforced transfer request stock and whole-number quantity limits in the API with integration tests.
	- Decisions: Reuse the existing stock product search API and barcode scanner hook; debounce search by 300 ms and request at most 10 results; check requested totals against movement-derived Central Warehouse stock inside the transfer transaction.
	- Validation: Full backend Jest suite passes (17 suites, 86 tests); frontend production build passes. Goods Receive already uses a server-searched product list with a 250 ms debounce, while Barcode Labels loads and filters the full product catalog client-side; neither screen was changed.
- [x] Fix outlet transfers dropdown to load dynamic outlets from settings
	- Files: settingsController.js (syncs saved outlets into OUTLET Locations, deactivates removed ones), locationController.js (returns isActive), stock-transfers-page.jsx (dropdown shows active outlets only), test in settings.integration.test.js.
	- Decisions: Transfers use Location ids, so Settings outlets are mirrored by name into Locations on save; removed outlets are deactivated, not deleted, to keep transfer history.
	- Validation: Settings and stock tests pass.
- [x] Goods Receive auto challan and vendor product auto-load
	- Files: `GET /api/stock/vendors/:id/next-challan` (goodsReceiveController, stockRoutes), `getNextChallanNumber` in services/stock.js, goods-receive-form.jsx, test in goods-receive.integration.test.js.
	- Decisions: Challan is CHN-{vendor memberId}-{count+1, 4 digits}, bumped until unused; field stays editable. Selecting a vendor immediately lists all its products; the search box filters them server-side (250 ms debounce).
	- Validation: Goods receive tests and frontend production build pass.
- [x] 3.1 Bill engine
	- Files: Pure bill-calculation service and unit tests for item/bill discounts, wallet shareholder discounts, VAT rates/order, and per-line vendor/company ledger splits.
	- Decisions: Calculate from MRP; allocate bill and shareholder discounts across lines in cents; keep vendor payable at vendor price and exclude VAT from company net.
	- Validation: Bill engine tests pass (5 tests); full backend Jest suite passes (18 suites, 91 tests).
- [x] 3.2a Probashi mock
	- Files: Backend-only Probashi wallet service, authenticated shareholder search/verification/balance/report/refund and purchase-history endpoints, mirrored member records, and focused tests.
	- Decisions: Mock mode is the default; live requests use environment-only credentials, HMAC signatures, a 5-second timeout, and two retries. Balance checks return only a sufficiency boolean. Wallet operations are audited; frontend contains no Probashi key usage.
	- Validation: Focused tests pass (2 suites, 14 tests), including all mock member states, transaction/refund behavior, HMAC signing/retry, shareholder APIs, and frontend credential scan. Full backend suite passes (20 suites, 105 tests).
- [x] 3.2b Shareholder screen
	- Files: API-backed shareholder directory with mobile/member ID search, valid/invalid/inactive status badges, and purchase history.
	- Decisions: Require an explicit search identifier type; display purchase dates, totals, order numbers, and payment statuses returned by the existing API.
	- Validation: Frontend production build passes; `/shareholders/directory` is generated successfully.
- [x] 3.2c Fix shareholder search
	- Files: Probashi-backed shareholder directory search, idempotent shareholder mirror upserts, explicit member status and purchase history in results, and search/model regression tests.
	- Decisions: Verify each search through the server-side Probashi service; preserve invalid members in the mirror and allow them to lack a mobile number.
	- Validation: Full backend Jest suite passes (20 suites, 111 tests); frontend production build passes; Probashi credentials remain server-side only.
- [ ] 3.2
- [x] 3.3 POS backend
	- Files: Authenticated POS scan, bill preview, verified-shareholder attach, checkout, and offline sync APIs; order line snapshots and offline idempotency; transactional stock movements, vendor ledgers, wallet and discount logs, audit records, and receipt data; POS integration tests.
	- Decisions: Calculate prices from server-side product data and bill engine rules; wallet is single-method and requires an active, verified, wallet-enabled member plus final-total balance sufficiency; insufficient wallet returns an MRP-repriced bill. Split only non-wallet payments. Discount limits use role percentages; above-limit checkout requires the request actor to be Super Admin and explicitly approve. Offline sync accepts non-wallet payments only and deduplicates by client offline ID.
	- Validation: Full backend Jest suite passes (21 suites, 117 tests), including wallet eligibility/insufficient balance, full rollback, stock and vendor ledger matching, discount approval, and idempotent non-wallet offline sync.
- [x] 3.4 POS frontend interface
	- Files: POS barcode scanner and cart; quantity, removal, item/bill discount inputs; verified shareholder modal; non-wallet split tender and full-wallet balance check; live server-priced bill summary and checkout; POS API service and billing validation tests.
	- Decisions: Keep bill totals and role-limit approval decisions server-authoritative; require a discount reason; never allow wallet split tender; require positive split amounts that equal the final total; show wallet sufficiency without exposing the balance.
	- Validation: POS billing frontend tests pass (4 tests); frontend production build passes.
- [x] 3.4b Hold/Park sale in POS billing
	- Files: frontend/src/components/pos/held-sales.jsx (localStorage hold store hook, Held Bills button with badge, modal with Restore/Discard); Hold Sale button and restore/overwrite-confirm logic in pos-billing-page.jsx.
	- Decisions: Held bills are stored in browser localStorage (offline POS, no backend change); cart, discounts, payment methods and amounts are saved; restore asks before replacing an occupied cart and removes the held entry.
	- Validation: frontend production build passes; no automated UI test added.
- [x] 3.4a Fix POS discount engine and prevent double shareholder discount
	- Files: Automatic verified-shareholder discount ordering and manual-reason rejection in POS bill calculations and validation; separated shareholder auto-discount and manual bill-discount UI; engine, API, and frontend validation tests.
	- Decisions: Apply eligible WALLET shareholder discounts after item and manual bill discounts; keep automatic shareholder discounts outside discretionary discount role limits and approval; reject manual discount reasons mentioning shareholders.
	- Validation: POS backend tests pass (2 suites, 17 tests); frontend billing tests pass (4 tests); role-limit and Super Admin approval behavior verified; frontend production build passes.
- [x] 3.4b Fix cashier POS outlet assignment and fallback
	- Files: Active/primary POS outlet fields and lookup; default outlet seeding and backfill for unassigned Cashier/Outlet Cashier accounts; default assignment for newly created cashiers; checkout outlet fallback and order/SALE movement regression tests.
	- Decisions: Seed Demo Outlet as active and primary; preserve existing cashier assignments; use the highest-priority active outlet when checkout has no assigned outlet; reject inactive or non-outlet cashier assignments.
	- Validation: Full backend Jest suite passes (21 suites, 126 tests); `git diff --check` passes.
- [x] 3.5a History returns API
	- Files: POS sales-history API with outlet, cashier, date, payment method, vendor, and shareholder filters; transactional full-bill returns, automatic stock restoration, vendor-ledger reversal, wallet-refund tracking, and integration/model tests.
	- Decisions: Limit non-admin history and returns to the assigned outlet; allow one return per bill; record manual/API wallet refund completion without calling Probashi because orders do not store provider transaction IDs.
	- Validation: Full backend Jest suite passes (22 suites, 130 tests); focused POS/return/model tests pass (3 suites, 20 tests); `git diff --check` passes.
- [x] 3.5b Shifts API
	- Files: POS cashier shift open/current/report/close APIs; unique open-shift constraint; opening cash, bill-tender summaries by payment method, expected/actual closing cash, cash difference, audit events, and integration tests.
	- Decisions: Attribute paid bills to the cashier, outlet, and backend creation time within the shift; expected cash equals opening float plus paid cash tenders; non-cash actuals reflect paid bill tenders, while cash actual is the counted drawer balance.
	- Validation: Full backend Jest suite passes (23 suites, 133 tests); shift tests verify expected cash against multiple bills and payment methods; `git diff --check` passes.
- [x] 3.5c Sales screens
	- Files: POS sales history filters and bill details; full-bill returns with wallet-refund status tracking; cashier shift opening, tender reconciliation, and day close; sales navigation and screen utility tests.
	- Decisions: Returns cover a whole bill; exchanges require a return followed by a new POS sale; wallet refund status records completion without initiating a provider transaction.
	- Validation: POS screen utility tests pass (3 tests); frontend production build passes; `git diff --check` passes.
- [x] 3.5d Cashier shift permission
	- Files: Dedicated `shifts:manage` permission in role management and backend validation; shift API guards, route access, and sidebar visibility; Cashier presets/seeds; role-save, shift-guard, and seed tests.
	- Decisions: Cashier shift open, current, report, and close operations require `shifts:manage` independently from general POS permissions.
	- Validation: Focused backend tests pass (3 suites, 18 tests); frontend production build passes; `git diff --check` passes.
- [x] 4.1
- [x] 4.1a Vendors API
	- Files: Authenticated vendor registration and directory APIs, Member Verify eligibility checks, audited status updates, Finance vendor-write permission, and GRN restrictions for suspended/closed vendors.
	- Decisions: Create vendors only for valid, active, wallet-enabled members who accepted a captured terms version; only Active vendors can start or approve GRNs, while existing sales remain permitted for suspended vendors.
	- Validation: Full backend Jest suite passes (24 suites, 141 tests), covering eligible, invalid, and inactive member registration plus suspended-vendor GRN creation and approval blocks.
- [x] 4.1b Vendor screens
	- Files: Register Vendor (Form A) with server-verified membership and current terms acceptance; searchable/status-filtered Vendor Directory with audited status updates; authenticated vendor API service and permission-filtered navigation.
	- Decisions: Expose only the latest effective vendor terms to users with vendor-write permission; prevent registration until active terms are loaded and accepted.
	- Validation: Frontend production build passes; focused vendor API tests pass (1 suite, 8 tests), including current-terms selection and vendor-writer access.
- [x] 4.1c Default vendor terms seed
	- Files: Idempotently add effective vendor terms v1.0 to global settings and cover the seed behavior with seeder tests.
	- Decisions: Preserve existing terms and only add v1.0 when that version is absent; its baseline effective date ensures later configured terms remain current.
	- Validation: Backend seeder and full Jest suite pass; test database seeded with the default vendor terms.
- [x] 4.2a Statements API
	- Files: Vendor sales ledger API with returns excluded from sales/payable/margin totals; period statement generation from stock movements and immutable ledger price snapshots; audited Draft/Approved/Paid workflow, payment details, unique statement numbering, and settlement integration tests.
	- Decisions: Treat statement sales and returns as quantities; calculate payable from snapshot vendor-price ledger values, subtracting returned vendor payable; lock Paid statements and prevent duplicate vendor periods.
	- Validation: Full backend Jest suite passes (26 suites, 151 tests), including statement-to-ledger figures, Paid locking, and past statement stability after product price changes.
- [x] 4.2b Statement screens
	- Files: Vendor Ledger & Earnings screen with vendor/date filters, sales and margin totals, monthly statement creation, approval/payment workflow, and printable monthly statement and paid receipt.
	- Decisions: Use persisted statement snapshots for print documents; expose receipts only after payment is recorded; require vendor-write permission for statement creation and status changes.
	- Validation: Frontend production build passes, including both dynamic print routes; `git diff --check` passes.
- [x] Fix: Add Product modal unit value and vendor autocomplete
	- Files: `unitValue` added to Product model, product routes/controller; new `vendor-autocomplete.jsx` (search by name, shop name, memberId via `/api/vendors?q=`), `searchVendors` service, product form modal.
	- Decisions: Selected vendor's ObjectId is stored in form; manual Vendor ID input removed. Unit Quantity sits beside the Unit dropdown.
	- Validation: Backend Jest passes (151 tests); frontend build passes.
- [x] 4.3a Settlement API
	- Files: services/vendorSettlementJob.js (hourly idempotent job started in server.js; creates Draft statements for Active/Suspended vendors on Settings cut-off dates, system-audited); vendorSettlementController/vendorRoutes (approve/pay need vendor-payouts:write, GET /api/vendors/payouts payout history needs vendor-payouts:read); VendorStatement (approvedBy/At, receiverName, autoGenerated); GoodsReceive.settlementRef; AuditLog actorId optional for system actions; tests vendor-settlements.integration and vendor-settlement-job.
	- Decisions: Payment requires method, reference, date and receiver; paying sets settlementRef = statement number and stamps it on that vendor's Approved GRNs in the period. Wallet payout is refused (403) while vendorWalletPayoutEnabled is false (501 if ever on, not built). Paid stays locked.
	- Validation: Full backend Jest suite passes (27 suites, 159 tests). Note: frontend payment form must now send receiverName (4.3b).
- [x] 4.3b Settlement screens
	- Files: Vendor Settlement & Payout queue with approve and payment capture actions; Payout History screen with vendor filtering, populated vendor summaries, and receipt links; vendor payout API service and permission-filtered navigation.
	- Decisions: Require vendor-payouts:write for approval/payment actions; capture the API-required receiver name; keep Paid statements in the read-only payout history.
	- Validation: Frontend production build passes; payout utility tests pass (3 tests); vendor settlement integration tests pass (8 tests); `git diff --check` passes.
- [x] 4.3
- [ ] 4.4
- [x] 5.1a Finance API
	- Files: routes/financeRoutes.js (mounted at /api/finance), controllers/financeController.js, controllers/payoutBatchController.js, services/revenueLedgerService.js, middlewares/expenseAttachmentUpload.js (PDF/PNG/JPEG, 5 MB, saved in backend/uploads/expenses, git-ignored); Expense gains locationId, attachment, updatedBy; tests/finance.integration.test.js.
	- Decisions: Revenue ledger by category = sales, discounts, VAT (separate column, never in income) and income = vendor-ledger companyNet (margin minus discounts, returns reduce it). A month is closed once its salary sheet is Paid; expenses in a closed month cannot be created or edited, and payroll expenses are never editable. POST /api/finance/payout-batches approves many Draft statements all-or-nothing, audited per statement plus the batch (vendor-payouts:write). All writes audited.
	- Validation: Full backend Jest suite passes (28 suites, 169 tests).
- [x] 5.1b Finance screens
	- Files: Revenue Ledger, Expenses, and Payout Approval screens; finance API service and utility tests; Finance navigation and expense-reader access to locations.
	- Decisions: Keep VAT separate from income, prevent editing payroll expenses, and limit payout approval batches to 100 statements as required by the API.
	- Validation: Frontend production build passes; finance utility test passes; location integration tests pass (4 tests); `git diff --check` passes.
- [x] 5.1
- [x] 5.2a Payroll API
	- Files: routes/payrollRoutes.js (mounted at /api/payroll), controllers/payrollController.js (employees, advances), controllers/salarySheetController.js (sheets, payslip), services/payrollService.js; SalarySheet lines gain advanceDeduction/otherDeductions/advanceIds; SalaryAdvance gains deductedSheetId/deductedMonth; tests/payroll.integration.test.js and tests/helpers/fakeModel.js.
	- Decisions: Employees need employees:read/write, advances and sheets need payroll:read/write. Sheet creation covers ACTIVE employees and deducts Paid, not-yet-deducted advances oldest first while within gross pay; the rest roll over. Advances are locked to a sheet on approval, so none are deducted twice. Draft lines allow allowances and other deductions only. Paying an Approved sheet creates exactly one Salary expense (category "Salary" auto-created, dated month-end, SALARY_SHEET source, unique index backed) and closes the month. Payslip is read-only per employee. All writes audited.
	- Validation: Full backend Jest suite passes (29 suites, 176 tests).
- [x] 5.2b Payroll screens
	- Files: Employee directory, monthly salary sheet creation/review/edit/approval/payment, employee payslips with print support, salary advances with approval/payment actions; payroll API service and permission-filtered HR/Payroll navigation.
	- Decisions: Keep payslips read-only, show advance deductions and statuses, use optional expense location for salary payments, and enforce employees/payroll permissions per screen and action.
	- Validation: Frontend production build passes; payroll utility tests pass (4 tests); `git diff --check` passes.
- [ ] 5.2
- [x] 5.3a Reconciliation API
	- Files: models/WalletReconciliation.js, services/walletReconciliationService.js, controllers/walletReconciliationController.js, routes in financeRoutes.js (GET /api/finance/wallet-reconciliation?date, POST .../run, POST .../:id/resolve); tests/wallet-reconciliation.integration.test.js.
	- Decisions: One record per Wallet bill, matched against the member's Probashi transaction report (mock/live service) by wallet amount, member ID and Asia/Dhaka business date. Status Pending/Matched/Mismatch with mismatchType MISSING or AMOUNT_MISMATCH. Run is idempotent; resolved records are kept. Resolving needs a reason (3-500 chars), only for mismatches, once; all writes audited. Read needs finance:read, run/resolve need finance:write (Super Admin/Finance). Totals include `unresolved` for the mandatory daily check; enforcing it at shift close/day end is left to the screens step. Mock report returns no transactions by default, so mock runs show Missing.
	- Validation: Full backend Jest suite passes (30 suites, 181 tests).
- [x] 5.3b Wallet Bill Log & Reconciliation screens
	- Files: Shareholder Wallet Bill Log with date/member filtering backed by a bounded, permission-protected WalletLog API; Finance Wallet Reconciliation with daily totals, run action, mismatch resolution reason dialog, and permission-filtered navigation.
	- Decisions: Wallet log dates use Asia/Dhaka business-day boundaries; log queries return at most 500 populated member/bill records. Reconciliation uses the existing audited API and clearly surfaces unresolved mismatches; only finance:write users can run or resolve.
	- Validation: Frontend production build passes; focused wallet/shareholder backend tests pass (3 suites, 17 tests); `git diff --check` passes.
- [x] 5.3
- [ ] 5.4
- [x] 6.1a Dashboard API
	- Files: services/dashboardService.js, routes/dashboardRoutes.js (GET /api/dashboard, mounted in server.js), tests/dashboard.integration.test.js.
	- Decisions: Needs dashboard:read. Total sales = PAID orders' grand totals (refunded excluded); margin income = sum of VendorLedger companyNet (returns are negative); today and this month use Asia/Dhaka boundaries; today's split sums payment lines by method and wallet bill total is today's WALLET payments; vendor payables due = Approved (unpaid) statements' net payable; recent activity = latest 10 audit entries; low-stock = products whose total stock movements are at or below a threshold (blueprint defines none, so default 10, override with ?lowStockThreshold). All sums in whole cents.
	- Validation: Tests compare each number to an independent calculation over the stored data; full backend Jest suite passes (32 suites, 187 tests).
- [x] 6.1b Dashboard screen
	- Files: API-backed dashboard with live sales, margin, payables, expense, payment-method chart, low-stock and recent-activity panels; responsive layout and refresh/error states.
	- Decisions: Use the existing dashboard API as the data source and chart today's recorded payment methods; display amounts in BDT.
	- Validation: Frontend production build passes without warnings; `git diff --check` passes.
- [ ] 6.1
- [x] 6.2a Reports API
	- Files: routes/reportRoutes.js (mounted at /api/reports), services/reportUtils.js, salesStockReportService.js, financeReportService.js, reportExportService.js (exceljs, pdfkit added); tests/reports.integration.test.js.
	- Endpoints (all take from/to YYYY-MM-DD, Asia/Dhaka, inclusive): GET /sales?groupBy=day|month, /stock?lowStockThreshold (opening/received/sold/closing, turnover = net units sold / average of opening and closing stock, low stock default 10), /vendor-profitability?format=json|xlsx|pdf, /profit-loss, /vat-discount. Sales/stock accept reports:read or reports:sales-stock:read; the rest need reports:read.
	- Decisions: Only PAID orders count. Profit/Loss = vendor margin income (line subtotal - vendor payable from the ledger) + own-stock margin (company line subtotal - Product.vendorPrice x qty, current cost since no cost history exists) - all discounts (item, bill, shareholder) - expenses; VAT is excluded as it is not income. Vendor profitability reports vendor payable and company net (margin minus discounts, returns subtracted) per vendor. All sums in whole cents.
	- Validation: Tests compare every report total with raw data and check Excel/PDF output; full backend Jest suite passes (33 suites, 194 tests).
- [x] 6.2b Report screens
	- Files: Filterable sales, stock, vendor profitability, profit/loss, and VAT/discount screens; permission-filtered reports navigation; Excel/PDF downloads for each report type; report export support added for sales, stock, profit/loss, and VAT/discount.
	- Decisions: Use shared report screen components and existing reports API; date and report-specific filters are reused for both data and exports. Preserve JSON as the default API response.
	- Validation: Frontend production build passes; focused reports integration tests pass (8 tests); `git diff --check` passes.
- [x] 6.2
- [ ] 6.3
- [ ] 6.4
- [x] 7.1 Security
	- Files: backend/config/security.js (CORS allow-list, login/API rate limiters, `$`-key NoSQL guard), backend/scripts/securityRouteCheck.js (`npm run security:routes`), backend/tests/security.test.js; changed server.js, authRoutes.js, authController.js, authMiddleware.js, errorMiddleware.js, rolesController.js, usersController.js, package.json (express-rate-limit, uuid override), .env.example.
	- Decisions: Login limited to 10 failed attempts / 15 min per IP+email (successes not counted); IPv6 login IP keys use express-rate-limit ipKeyGenerator; API limit 600/min per IP; CORS origins from CORS_ORIGINS (localhost:3000 only in dev, none in production); JSON body 1 MB; JWT pinned to HS256; removed login debug logs; failed logins audited as LOGIN_FAILED; role and user changes now audit before/after (incl. role, active state, password-changed flag); multer and bad-JSON errors return safe messages, 500s are generic.
	- Validation: 34 suites / 201 tests pass; route script checked 113 routes (401 without token, 403 with no-permission role); backend npm audit 0 vulnerabilities. IPv6 subnet rate-limit regression passes; full backend suite passes (43 suites / 247 tests) with no ERR_ERL_KEY_GEN_IPV6 warning. Frontend audit still shows 5 build-tool issues (next/postcss/tailwind) that need major upgrades (Next 16, Tailwind 4); left for a planned upgrade.
- [x] 7.2 End to end
	- Files: backend/tests/e2e-month.integration.test.js (real app + real models on in-memory MongoDB replica set via mongodb-memory-server; only the Probashi service is stubbed); fixed backend/controllers/goodsReceiveController.js and stockTransferController.js; devDependency mongodb-memory-server.
	- Flow: vendor, 2 products, 2 GRNs, transfer to outlet (dispatch + receive), shift, cash bill, wallet bill, returned bill, shift close, wallet reconciliation, vendor statement Draft/Approved/Paid, 2 expenses, P&L.
	- Manual P&L (BDT): vendor margin (300-180)+(200-120)=200; own-stock margin 100-2x40=20; discounts 10 (5% shareholder on the 200 wallet bill); expenses 150+50=200; net = 200+20-10-200 = 10. Returned bill excluded. Vendor net payable (6 sold - 1 returned) x 60 = 300. Shift expected cash 500+400=900, counted 895, difference -5. Report returned exactly these.
	- Bug found and fixed: stock movements for GRN approve and transfer dispatch/receive were written with a session and several documents without `ordered: true`, so multi-line transfers (and multi-line GRNs) failed with a 500. Earlier mocked tests could not see it.
	- Validation: new test passes; full suite 241 pass, 2 fail (models.test.js, locations.integration.test.js) which fail identically before my changes (VendorRegistration model and location expectations), left alone.
- [ ] 7.3
- [ ] 7.4
- [x] POS simplification (post-7.1)
	- Files: frontend/src/components/pos/{item-scanner,bill-summary,payment-panel,pos-billing-page}.jsx.
	- Decisions: shareholder card removed; barcode auto-adds on Enter or 150ms after input (6+ chars), then clears and refocuses; Full wallet payment shows a client-side 5% subtotal discount. Backend is unchanged, so wallet checkout still needs backend support for a shareholder-less 5% discount.
	- Validation: frontend production build passes.

- [x] POS hold-sale modal fix
	- Files: frontend/src/components/pos/hold-sale-modal.jsx, pos-billing-page.jsx.
	- Decisions: replaced unsupported window.prompt with a React modal (optional customer name/token note); confirm holds and clears cart.

- [x] Sync Add Role permissions with full sidebar menu structure
	- Files: backend/config/permissionCatalog.js, backend/controllers/rolesController.js, backend/routes/{roleRoutes,reportRoutes}.js, frontend/src/app/roles/manage/permission-options.js + page.jsx, frontend/src/components/common/{navigation.js,sidebar.jsx,app-shell.jsx}, frontend/src/store/use-auth.js.
	- Decisions: 34 sidebar pages each get <page>:read/<page>:write flags stored on the role; backend expands them to legacy flags so existing route guards keep working (non-report routes stay module-level). Report routes accept per-report flags exactly. Legacy roles are mapped to page flags when edited. Sidebar/route gating uses page flags when a role has any.
	- Validation: users-roles and reports tests pass; frontend build passes.

- [x] Sidebar redesign
	- Files: frontend/src/components/common/sidebar.jsx, navigation.js, app/globals.css.
	- Decisions: PureBazar palette (#181B1E, #82C341, #F58220 reserved for badges); accordion groups with one open at a time, active group auto-expands, longest-href active match; added General Settings child so /settings stays reachable; Expense Categories links to /finance/expenses (where categories are managed).
	- Validation: frontend production build passes.

- [x] Theme switcher (Dark / Light / System)
	- Files: frontend/src/components/common/{theme-provider,theme-toggle}.jsx, sidebar.jsx, app/{layout.jsx,theme.css}.
	- Decisions: custom ThemeProvider/useTheme (no new dependency); preference saved in localStorage ("purebazar-theme"); inline head script sets data-theme before first paint (no flash); dark = #181B1E base, muted-white text, #82C341 accent; light = #F3F4F6 base, slate text, green accent; theme.css overrides CSS variables and remaps Tailwind slate/red/green/amber utilities in dark; Sun/Moon/Laptop toggle in sidebar footer.
	- Validation: frontend production build passes.

- [x] Redesign user profile dropdown menu
	- Files: frontend/src/components/common/header.jsx, app/theme.css.
	- Decisions: rounded-xl-style card, avatar + name + green role badge header, divider, Settings/LogOut lucide icons (red-tinted sign out), hover transitions, outside-click and Escape close.
	- Validation: frontend production build passes.

- [x] Update primary buttons to PureBazar brand orange theme
	- Files: frontend/src/app/globals.css, frontend/src/app/theme.css, frontend/src/components/pos/hold-sale-modal.jsx, frontend/src/components/pos/held-sales.jsx.
	- Decisions: Primary buttons use #F58220 with #E07318 hover, white text, and orange focus/active rings; navigation accents remain Pure Green #82C341; POS modal confirmation and restore actions use shared primary/neutral button variants.
	- Validation: Frontend production build passes.

- [x] Enhance dashboard with dynamic Recharts visualizations and modern KPI cards
	- Files: backend/services/{dashboardTrends,dashboardService}.js, frontend/src/components/dashboard/{dashboard-screen,dashboard-charts}.jsx, dashboard.css, frontend/package.json (recharts).
	- Decisions: dashboard API now also returns salesTrend (daily 14d / weekly 8w / monthly 6m), monthlyFinance (revenue vs expenses, 6 months) and yesterdaySales, all Asia/Dhaka and cent-rounded; Area chart with #82C341 to #F58220 gradients and Daily/Weekly/Monthly toggle; payment donut with custom tooltip and legend; grouped revenue/expense bars; KPI cards tinted with glow icons and "vs yesterday" badge on Today's sales (other cards have no prior-period data, so no invented percentages); fixed-height chart boxes avoid layout shift; stock and activity cards have status badges and orange action links (Restock, View all).
	- Validation: dashboard integration tests pass; frontend production build passes.

- [x] Fix POS minimum quantity logic, add live product search, and optimize Xprinter print integration
	- Files: backend/services/posCatalogService.js (scan + GET /pos/search, both return outlet stock), controllers/posController.js, routes/posRoutes.js, tests/pos-cart-utils.test.js; frontend/src/components/pos/{item-scanner,cart-panel,pos-billing-page,invoice-modal}.jsx, xprinter-print.css, services/{pos,pos-cart-utils.cjs,code39.cjs}.
	- Decisions: search matches name/barcode (products have no SKU field yet); qty is whole number 1..stock, minus disabled at 1, removal only via trash; stock-out/over-stock shows toast 'Stock limit reached for this product' and blocks checkout; checkout opens Invoice modal with Receipt (80mm/58mm, Code 39 order barcode) and Label (50x30mm EAN-13) modes printed via window.print() and @media print. Store logo is a text mark (settings are admin-only).
	- Validation: backend 35 suites / 208 tests pass; frontend production build passes.

- [x] Separate label printing to inventory barcodes page and add PureBazar header branding
	- Files: frontend/src/components/pos/{invoice-modal.jsx,xprinter-print.css} (labels removed; receipt-only 80mm/58mm), app/inventory/barcodes/page.jsx, app/globals.css, services/barcodeEngine.js, utils/print-esc.js, backend/tests/barcode-engine.test.js.
	- Decisions: every label (preview, print, TSPL, ESC/POS) carries a PureBazar header; added direct Print TSPL (Xprinter, Web Serial) alongside TSPL/ESC-POS export; 50x30mm label.
	- Validation: barcode engine test passes; frontend production build passes.

- [x] Replace awkward top alert banner with sleek floating toast notifications
	- Files: frontend/src/components/pos/error-toast.jsx (new), pos-billing-page.jsx, app/globals.css (pb-toast-in animation).
	- Decisions: stock-limit and form validation errors show as a top-right dark glass toast with orange accent border, icon, dismiss button; no full-width banner. Inline checkout/preview errors remain in the bill summary.
	- Validation: frontend production build passes.

- [x] Add role-specific work progress metrics and customized KPI dashboards
	- Files: backend/services/roleDashboardService.js (new), routes/dashboardRoutes.js, services/dashboardService.js (exports lowStockAlerts), models/Settings.js + controllers/settingsController.js (dailySalesTarget), tests/role-dashboard.integration.test.js; frontend/src/components/dashboard/{cashier-dashboard,inventory-dashboard,dashboard-shared}.jsx, dashboard-screen.jsx, dashboard.css.
	- Decisions: GET /dashboard picks the view server-side from the user's role, so each role only receives its own data. Super Admin/Owner/'*' = full enterprise view (unchanged); Cashier/Outlet Cashier = own bills only (today's sales vs target, bill count, Cash/bKash/Card split, open-shift cash, recent bills, Open POS Billing button); Inventory Manager = stock out/low counters, pending GRNs (Draft), reorder suggestions (restore 2x threshold), fastest movers (30 days of SALE movements), recent adjustments; other roles get an empty 'general' view (no business data). Daily target is a new optional setting dailySalesTarget (0 = not set, progress bar replaced by a hint).
	- Validation: backend 36 suites / 212 tests pass (role tests assert cashier/inventory responses contain no revenue/margin/payables); frontend production build passes.- [x] Margin-safe piece pricing
	- Files: backend/utils/piecePricing.js, Product model/controller/routes (unitsPerPackage, subUnitPriceOverride, subUnitPrice), POS bill/checkout/catalog services (unit: PIECE), product form modal, backend/tests/piece-pricing.test.js.
	- Decisions: piece price = ceil(MRP / pieces to the cent), e.g. 1000/30 = 33.34; manager override allowed but not below the rounded price; PIECE cart lines multiply pieces by that price and deduct pieces/unitsPerPackage from stock.
	- Validation: 30 pieces of a BDT 1000 box total 1000.20; backend jest (37 suites) and frontend build pass.

- [x] Retail Piece Price label/placeholder
	- Files: frontend/src/components/inventory/product-form-modal.jsx.
	- Decisions: label 'Retail Piece Price (Optional)', bilingual placeholder; empty value already falls back to MRP / piecesPerPackage (rounded up).
- [x] Unit in product display name
	- Files: backend/utils/productDisplay.js; productsController, posCatalogService, goodsReceiveController (add unitLabel + displayName); products page, POS scanner/cart, GRN and transfer forms use displayName.
	- Decisions: stored product name unchanged; display is 'Name [UnitAbbreviation]'. Backend tests pass except pre-existing locations test (isActive field).

- [x] POS piece selling
	- Files: pos-cart-utils.cjs, pos-billing-utils.cjs, cart-panel.jsx, pos-billing-page.jsx, held-sales.jsx, Order.js (line unit), posCheckoutService.js, posCatalogService.js, tests.
	- Decisions: field is unitsPerPackage (not piecesPerPackage); cart line has Box/Pcs selector; piece price = subUnitPrice (override or rounded-up MRP/units); stock deducts quantity/unitsPerPackage boxes with 1e-9 tolerance; pieces must be whole numbers.
	- Validation: new POS piece tests pass; only pre-existing locations.integration test fails.

- [x] Display stock counts in human-readable box and piece units
	- Files: frontend/src/services/stock-units.cjs (+test); stockController.js (returns unitsPerPackage, rounds quantity); stock-counts-page.jsx; warehouse/page.jsx.
	- Decisions: stored quantity stays in boxes (fraction); UI shows 'N Box(es) and M Pcs' and Stock Count takes Boxes + Pieces inputs converted to boxes on save. Only pre-existing locations test fails.


- [x] Global notification and approval alert system
	- Files: backend/services/notificationService.js, routes/notificationRoutes.js (GET /api/notifications), server.js, tests/notifications.integration.test.js; frontend/src/components/common/{notification-bell.jsx,header.jsx}, services/notifications.js, app/globals.css.
	- Decisions: header bell shows a blinking red counter badge; dropdown groups Stock Counts (PendingApproval), Adjustments (Pending), Transfers (Requested/Dispatched), GRNs (Draft) and Low Stock; each group/item links to its module page. Groups are filtered by the user's stock:read / stock:transfer:read permissions. Polls every 30s, on focus and on open.
	- Validation: 3 new tests pass; backend 38/39 suites pass (only pre-existing locations test fails); frontend build passes.


- [x] Floating toast notifications
	- Files: frontend/src/components/common/toaster.jsx (Sonner Toaster in app/layout.jsx, top-right, 3.5s auto-dismiss), hooks/use-toast-messages.js; Stock Counts, POS, Products and Settings now fire toast.success/toast.error and the inline banners were removed.
	- Decisions: Sonner added as dependency; Settings load-failure banner kept because the form is not rendered then. Validation: frontend build passes (no frontend UI test runner exists); not browser-tested.

- [x] Bilingual English/Bengali language switcher
	- Files: frontend/src/i18n/ (language-provider.jsx, translate.js, bn*.js dictionaries), components/common/language-switcher.jsx (header, next to the bell), tests/i18n.test.mjs; sidebar/header/app-shell and ui primitives (Table, Modal, Button, Input, Select, Card, Badge) translate via a lookup; static page text wrapped in <T>.
	- Decisions: English text is the dictionary key, unknown/dynamic text falls back to English; choice saved in localStorage (purebazar-language) and applied after hydration. Validation: 'npm test' in frontend passes (6 tests incl. a check that every <T> literal has a Bengali entry); frontend build passes; not browser-tested.

- [x] Standardize dynamic toast notifications across all system modules
	- Files: 27 pages/components (Expenses, Revenue Ledger, Payout Approval, Wallet Reconciliation, Vendors, Shareholders, HR & Payroll, Reports, Inventory, Roles) now call hooks/use-toast-messages and their inline error/notice banners were removed.
	- Decisions: POS shift-close/returns/sales-history and small modal field errors keep inline text. Validation: frontend npm test and next build pass; not browser-tested.

- [x] Fix dashboard widget mapping for Operations Manager and custom roles
	- Files: backend/services/roleDashboardService.js, frontend dashboard-screen.jsx, role-dashboard test.
	- Decisions: roles with dashboard:read plus sales/inventory/finance read permissions get matching cards; roles with none still see the empty message.

- Global toast migration: removed remaining inline error/notice banners (POS shift close, returns, sales history, item scanner, shareholder modal, roles/users, roles/manage, quick-add brand/category/unit modals); all now use useToastMessages (sonner). Dashboard load-error banner (with retry) and permission/loading states intentionally kept.

- [x] Centralize system-wide pending actions across Vendors, Finance, HR, POS, and Inventory modules
	- Files: backend/services/notificationService.js (new groups: vendor payout requests = Draft VendorStatement -> /vendors/payouts, approved payouts awaiting payment -> /finance/batch-payout, wallet reconciliation Pending/Mismatch -> /finance/wallet-reconciliation, Draft salary sheets -> /payroll/salary-sheets, Draft salary advances -> /payroll/advances), tests/notifications.integration.test.js. Bell badge/dropdown needed no change (renders any group and links to it).
	- Decisions: groups gated by vendor-payouts:read, finance:read, payroll:read, salary-advances:read. Returns are not included: the blueprint/models have no return approval mode or pending-return state. Validation: notifications tests pass (3).
- [x] Dynamic base unit labels (dual-unit Pack + Pcs)
	- Files: backend/utils/productDisplay.js (packageUnitName), stockController, posCatalogService, frontend cart-panel, pos-billing-page, stock-counts-page, warehouse page, stock-units.cjs (+test).
	- Decisions: pack label comes from the product's Unit name (Dozen/Box/Bag), falls back to Box; pieces math still uses unitsPerPackage.

- [x] Product form: auto total pieces
	- Files: frontend/src/services/unit-pieces.cjs, product-form-modal.jsx, frontend/tests/unit-pieces.test.mjs.
	- Decisions: fixed-ratio units (Doz/Dozen=12, Pair=2, Gross=144) default pieces = quantity x ratio; manual edit of pieces stops auto-fill; Box/Carton have no fixed ratio so stay manual. Piece/retail prices derive from pieces instantly.
	- Validation: frontend tests pass (Doz x 10 = 120).

- [x] Configurable pieces per package
	- Files: frontend/src/services/unit-pieces.cjs, product-form-modal.jsx, frontend/tests/unit-pieces.test.mjs.
	- Decisions: new 'Pieces per Package' field (Doz pre-fills 12, others open); total pieces = quantity x pieces per package is sent as unitsPerPackage; base piece cost = MRP / total pieces; override validated against the unrounded cost.
	- Validation: frontend unit tests pass (10 Doz @1600 -> 120 pcs, 13.33; 5 Box x50 @1000 -> 250 pcs, 4.00).

- [x] Make POS cart unit dropdown dynamic based on product base unit
	- Files: backend/services/posCatalogService.js, backend/tests/pos-catalog-unit.test.js.
	- Decisions: root cause was toItem overriding packageUnitName with an undefined product field, so the cart always fell back to 'Box'. Removed the override; the Unit name from displayFields is used. Doz/Box/Carton all use unitsPerPackage for the Pcs ratio. Validation: POS tests pass (21).

- [x] Ensure instant real-time UI updates for calculated base piece cost helper text
	- Files: frontend/src/components/inventory/product-form-modal.jsx, frontend/tests/unit-pieces.test.mjs.
	- Decisions: helper text is computed during render from MRP, unit quantity and pieces per package only (no longer hidden until vendor price is entered), so every keystroke updates it. Validation: frontend tests pass (MRP 1550, qty 10, 12 -> 10 pieces/pkg gives 15.50 from 100 pieces).

- [x] Fix POS checkout multi-document transactional create error
	- Files: backend/services/posCheckoutService.js, backend/tests/pos.integration.test.js.
	- Decisions: pass `ordered: true` when writing variable-length stock movement, vendor ledger, and discount log batches with a MongoDB session; this satisfies Mongoose's `create()` requirement while keeping writes in the transaction.
	- Validation: POS checkout and piece-pricing tests pass (2 suites, 20 tests); regression asserts ordered transactional stock and vendor-ledger writes.

- [x] Fix POS cart per-package unit price calculation from total MRP
	- Files: backend/utils/piecePricing.js, backend/services/posCatalogService.js, backend/tests/piece-pricing.test.js, backend/tests/pos-cart-utils.test.js, backend/tests/pos-catalog-unit.test.js, backend/tests/pos.integration.test.js, frontend/src/services/pos-cart-utils.cjs, frontend/src/components/pos/pos-billing-page.jsx, frontend/src/components/pos/cart-panel.jsx.
	- Decisions: package price is total MRP divided by unit quantity; piece price continues to use total pieces and the optional retail override. Products without a positive unit quantity retain their existing MRP behavior.
	- Validation: targeted backend POS tests pass (4 suites, 28 tests); frontend tests pass (11 tests); frontend production build passes. POS preview verifies MRP 1557 / quantity 10 gives BDT 155.70 per package and BDT 12.98 per piece.

- [x] Vendor KYB and Logistics registration
	- Files: backend/models/VendorRegistration.js, utils/vendorKybValidation.js, middlewares/vendorKybUpload.js, controllers/vendorRegistrationController.js, routes/vendorRoutes.js (POST/GET /api/vendors/registrations), tests/vendor-registration.test.js; frontend components/vendors/vendor-kyb-form.jsx, app/vendors/register/kyb, services/vendor-kyb.cjs, tests/vendor-kyb.test.mjs.
	- Decisions: two-step form (legal + owner NID, then warehouse logistics); Trade License and Owner NID uploads required (PDF/PNG/JPEG, 5MB, magic-byte checked, stored in uploads/vendor-kyb); payouts are a fixed note 'Flexible payout managed on demand'; status defaults PENDING; submission audited (VENDOR_KYB_SUBMITTED). Separate from the existing Form A vendor model; no approve/reject endpoint yet. Validation: backend 5 tests and frontend 15 tests pass, build passes.
- [x] 4.1d Update Form A vendor registration UI and schema with detailed KYB and personal fields
	- Files: Expanded Form A owner identity and business verification fields; persisted fields and endpoint validation in the Vendor model/API; Bengali translation coverage and vendor registration tests.
	- Decisions: Keep Probashi member verification and current-terms acceptance; require NID/passport, trade license, mobile, and present, permanent, and business addresses; retain payout fields only as optional legacy data.
	- Validation: Focused backend and frontend tests and frontend production build pass.
- [x] 7.3 Backup deploy
	- Files: backend/utils/dbBackup.js, scripts/backupDb.js, scripts/restoreDb.js, tests/dbBackup.test.js (+ npm run backup/restore); backend/Dockerfile, frontend/Dockerfile, .dockerignore files, docker-compose.yml, nginx/nginx.conf, .env.example, docs/DEPLOY.md.
	- Decisions: backup is pure Node (gzip NDJSON in EJSON + indexes + per-collection counts manifest), so no mongodump is needed; restore refuses a non-empty target unless --drop and compares counts. Daily backup = compose 'backup' service looping every 24h, 14-day retention. nginx routes /api to backend and / to frontend (frontend built with NEXT_PUBLIC_API_URL=/api). Uploads are a separate volume, not in the DB backup.
	- Validation: jest backup tests pass (2); real CLI backup of 1202 docs restored into a new database with all counts matching; backend started against MongoDB and /api/health returned ok; frontend production build passes. NOT done: Docker is not installed on this machine, so images were not built and compose health checks were not run - run 'docker compose up -d --build' per docs/DEPLOY.md on a Docker host.
- [x] 7.4 Go-live checklist
	- Files: `docs/GO-LIVE.md`.
	- Decisions: Documented merchant settlement, VAT and accounting, margin governance, consignment terms, staff training, the single-outlet pilot, and production verification. No production configuration or secrets were changed.
	- Validation: Documentation-only change; manually checked checklist coverage. No automated test applies.

- [x] P7 Location accounting
	- Files: VendorLedger location enforcement and `backend/scripts/migrateVendorLedgerLocations.js`; accounting location scope for expenses, revenue, vendor ledger and reports; location filters on accounting/report screens; location-aware payroll expense recording; regression tests.
	- Decisions: Ledger lines take Order.outlet; the migration backfills from linked orders and uses Central Warehouse when no order is available. Vendor statements and payouts remain company-wide; only vendor ledger activity is location-filtered. New expenses require a location, locked users are forced to theirs, and Super Admin/canViewAllLocations users may select any active location. All-location results preserve existing totals. Run `npm run migrate:vendor-ledger-locations -- --apply` after deploying.
	- Validation: Backend Jest 46 suites / 295 tests pass; frontend production build passes. Frontend test suite has 1 existing i18n dictionary failure (9 untranslated literals in untouched screens; 28/29 tests pass).

- [x] P7 fix empty location filter
	- Files: accounting location filter and finance/vendor query serialization; optional locationId validation for vendor ledger, expenses, revenue, and reports; endpoint regression tests for missing/empty filters, locked users, statements, payouts, and shifts.
	- Decisions: All locations omits locationId from the frontend request; missing or blank accounting locationId resolves through the existing middleware (all for authorized viewers, assigned location for locked users). Statements/payouts remain company-wide; shift access remains outlet-specific.
	- Validation: Backend Jest 46 suites / 320 tests pass; frontend production build passes. Frontend tests remain 28/29 because the existing i18n dictionary test reports 9 untranslated literals on unrelated screens.

- [x] Fix outdated tests
	- Files: `backend/tests/models.test.js`, `backend/tests/locations.integration.test.js`, `backend/tests/barcode-engine.test.js`.
	- Decisions: Updated expected model registration, location activity status, and centered 50mm label barcode position.
	- Validation: `npm.cmd --prefix backend test` passes (43 suites, 246 tests).

- [x] Feature: auto-convert kg to grams for retail sales
	- Files: `frontend/src/components/inventory/product-form-modal.jsx`, `backend/tests/products.integration.test.js`.
	- Decisions: `isRetailSale` checkbox shows only when the selected unit is Kg; on submit quantity is multiplied by 1000 (rounded) and the unit switches to the existing Gram unit (error if none exists). Backend already accepts any non-negative `unitValue` and unitId, so no controller change was needed; price/MRP/margin logic untouched.
	- Validation: products integration tests pass (6); modal parses cleanly. Not run: UI in browser.

- [x] UI: format gram stock display to Kg and Gram
	- Files: `frontend/src/services/stock-units.cjs` (new `formatStockDisplay(quantity, unit)`, `isGram`; `formatStock` uses it for Gram), `stock-units.test.cjs`, `components/pos/cart-panel.jsx`, `app/inventory/products/page.jsx` (new Unit size column).
	- Decisions: Display only (1700 -> '1 Kg 700 Gram', 2000 -> '2 Kg', 500 -> '500 Gram'); warehouse stock and stock count get it through `formatStock`. Backend, price and margin logic untouched; quantities stay in grams.
	- Validation: stock-units tests pass and build passes. Frontend suite has 1 pre-existing failure (Bengali translation missing for the retail-sale checkbox label in product-form-modal), not related.

- [x] Feature: allow Kg input in GRN for gram-based products
	- Files: `frontend/src/components/inventory/goods-receive-form.jsx`, `backend/controllers/goodsReceiveController.js`.
	- Decisions: product search now returns `isWeightBased` (Gram unit); the GRN form shows a Kg hint and on submit multiplies received/accepted/rejected by 1000 (rounded) for those products. Stored quantities stay in grams; saved-receive API unchanged, so no double conversion.
	- Validation: backend goods receive tests run; UI not tested in browser.

- [x] UI: remove unit quantity / initial stock input from product creation form
	- Files: `frontend/src/components/inventory/product-form-modal.jsx`, `frontend/src/i18n/bn-pages.js`, `backend/controllers/productsController.js`, `backend/routes/productRoutes.js`, `backend/tests/products.integration.test.js`.
	- Decisions: product creation no longer collects or accepts `unitValue`; pieces per package is used directly. Removed the Kg-to-Gram creation toggle that depended on the removed quantity. Existing product `unitValue` data remains available to POS and can still be updated; initial stock remains managed through GRN.
	- Validation: product API integration tests pass (6 tests); frontend tests pass (22 tests); frontend production build passes.

- [x] Feature: allow Kg input and formatted stock display in outlet transfers
	- Files: `frontend/src/components/inventory/stock-transfer-request-form.jsx`.
	- Decisions: Central Warehouse stock shown via `formatStockDisplay` for weight-based products; quantity input is in Kg (step 0.001) and converted to grams on submit, so the backend still receives grams. Backend unchanged.
	- Validation: frontend build; UI not tested in browser.

- [x] UX: intuitive Kg input and pricing calculation in POS for weight products
	- Files: `frontend/src/components/pos/weight-quantity-input.jsx` (new), `cart-panel.jsx`, `pos-billing-page.jsx`, `frontend/src/services/stock-units.cjs` (+ tests).
	- Decisions: gram-based cart lines get a Kg/Gram selector (default Kg, +/- steps 1 Kg or 100 g); input is converted to whole grams for cart state, payload and stock checks; new weight lines start at 1 Kg (or max stock). Price stays MRP / unitValue per gram, so 20 BDT/Kg gives 20 for 1 Kg and 10 for 0.5 Kg. Backend untouched.
	- Validation: stock-units tests pass, next build passes; UI not tested in browser.

- [x] Fix: bypass shareholder verification for full wallet payment and adjust split validation rules
	- Files: `backend/services/billEngine.js`, `posBillService.js`, `posCheckoutService.js`, `frontend/src/components/pos/pos-billing-page.jsx`, `bill-summary.jsx`, backend tests.
	- Decisions: Full wallet payment always gets the 5% discount from the server bill engine (no Probashi verification for now); the frontend no longer applies it a second time. Wallet payment amount is set to the final total, and the 'Payments must equal the final bill total' rule applies only to Cash/bKash/Nagad/Card. Balance check and WalletLog are skipped when no member is attached.
	- Validation: backend POS tests and frontend POS utils tests pass; UI not tested in browser.

- [x] UI: show quantity with appropriate units in sales history details and receipts
	- Files: `frontend/src/services/stock-units.cjs` (new `formatLineQuantity`, + tests), `frontend/src/components/pos/sales-history-page.jsx`, `invoice-modal.jsx`, `backend/models/Order.js`, `backend/services/posCheckoutService.js`, `posHistoryReturnService.js`.
	- Decisions: order lines now store `packageUnitName` (the sold unit's name); sales history fills it in for older orders from the product's unit. Gram products show Kg/Gram via existing `formatStockDisplay`; PIECE lines show Pcs; others show their unit name (e.g. Box).
	- Validation: stock-units tests and backend POS tests pass; UI not tested in browser.
- [x] Feature: allow intuitive Kg input in Stock Count for gram-based products
	- Files: `frontend/src/components/inventory/stock-counts-page.jsx`.
	- Decisions: gram-unit single-unit products show a Kg field (decimals like 49.3, 3 dp) prefilled from system stock with a live Kg/Gram preview; converted to whole grams via `toGrams` on submit, so backend counts/differences stay in grams. No backend change needed.
	- Validation: component parses; UI not tested in browser.
- [x] Feature: manual unit and price selection for barcode label printing across all products
	- Files: `frontend/src/services/barcodeUnits.js` (Kg/Gram options for weight-based products), `backend/tests/barcode-engine.test.js`; `inventory/barcodes/page.jsx` already had per-item Unit dropdown, price override and original price feeding TSPL/ESC-POS/Xprinter output.
	- Decisions: weight products (Gram base, no pieces) offer Kg (price = per-Kg MRP, default) and Gram (per-gram price); picking a unit resets price to that unit's price, which stays editable. Label name gets the unit suffix.
	- Validation: barcode engine tests pass (4); UI not tested in browser.

- [x] Feature: universal unit dropdown and manual price override for barcode label printing
	- Files: `frontend/src/services/barcodeUnits.js` (adds Box, Pcs, Pack, Packet, Kg, Gram, Liter, ML, Dozen, Bag, Bottle, Carton, Pair, Set, Meter after the product's own units), `frontend/src/app/inventory/barcodes/page.jsx`, `backend/tests/barcode-engine.test.js`, `frontend/tests/barcode-units.test.mjs`.
	- Decisions: changing the unit no longer resets or rescales the price or original price; the typed price is kept and fully manual. Extra units use the product MRP only as a placeholder. No backend API change (label engine is shared code).
	- Validation: frontend barcode-units tests (5) and backend barcode engine tests (4) pass; UI not tested in browser.

- [x] Feature: dynamic package size and weight tag for barcode label printing
	- Files: `frontend/src/services/barcodeEngine.js`, `frontend/src/app/inventory/barcodes/page.jsx`, `backend/tests/barcode-engine.test.js`.
	- Decisions: optional per-item "Package Size / Weight Tag" (max 20 chars) replaces the unit in the label name, e.g. "Potato (5 Kg)"; blank falls back to "Potato (Kg)". Preview, TSPL and ESC/POS all use the shared label name. No backend API change.
	- Validation: backend barcode engine tests (5) pass; UI not tested in browser.
- [x] Feature: universal mobile camera barcode scanning across all inventory and POS modules
	- Files: `frontend/src/components/common/camera-barcode-scanner.jsx`, product/warehouse/barcode-label pages, GRN, outlet transfer, stock adjustment, stock count, and POS scanner surfaces; `frontend/src/hooks/use-barcode-scanner.js`; frontend package manifests.
	- Decisions: use `html5-qrcode` with the rear-facing camera (`facingMode: environment`); a shared responsive modal control stops after the first successful decode and routes the value through each module's existing search or add-item handler. Camera permission and startup errors are shown in the modal.
	- Validation: frontend production build passes; frontend tests have one pre-existing Bengali translation failure for the retail-sale checkbox label.- [x] UI: show camera barcode scan button exclusively on mobile responsive view
	- Files: `frontend/src/components/common/camera-barcode-scanner.jsx`.
	- Decisions: the shared component wraps the button in a `block md:hidden` span, so every module (POS, stock count, transfers, adjustments, GRN, products) hides it at md and wider, where physical scanners are used. The wrapper avoids a clash with the `.ui-button` inline-flex rule.
	- Validation: not tested in browser.

- [x] Fix: standardize unit display and human-readable stock formatting in POS and inventory search components
	- Files: `frontend/src/services/stock-units.cjs` (new `productLabel`, `stockText`), POS item scanner, POS billing page, GRN form, stock transfer request form, stock adjustments page, `stock-units.test.cjs`.
	- Decisions: gram products show e.g. `59 Kg 300 Gram` instead of `59300` and drop the raw `[g]` name tag; other units keep their tag. Cart rows and the warehouse stock column already used the shared formatters.
	- Validation: stock-units tests (10) pass; UI not tested in browser.

- [x] Refactor: remove Dozen unit option from product unit dropdown
	- Files: `backend/seeders/seedRoles.js`, `backend/controllers/inventoryController.js`, backend unit list and seeder tests.
	- Decisions: Dozen (doz) is no longer seeded or returned in the unit list used by unit setup and product creation; existing product records and all other units remain unchanged.
	- Validation: focused inventory and seeder tests pass.

- [x] UI: enhance mobile barcode scan button with a modern icon and clean layout
	- Files: `frontend/src/components/common/camera-barcode-scanner.jsx`.
	- Decisions: the shared scanner is now a rounded-xl bordered 44px icon button (lucide ScanBarcode, hover/active/disabled states) sitting beside the search input; still `block md:hidden` and opens the camera modal. Applies to POS, Stock Count, Transfers, Adjustments, GRN, Products, Warehouse, Barcodes.
	- Validation: not tested in browser.

- [x] Fix: handle camera scanner stop state safely to prevent runtime crash
	- Files: `frontend/src/components/common/camera-barcode-scanner.jsx`.
	- Decisions: a `safeStop` helper only stops when the scanner is scanning/paused and swallows errors, so missing camera, denied permission or already-closed state shows the error/closes the modal without crashing.
	- Validation: not tested in browser.

- [x] Fix: correct POS cart available stock calculation and unit conversion ratio
	- Files: `frontend/src/services/pos-cart-utils.cjs`, `backend/tests/pos-cart-utils.test.js`.
	- Decisions: stock stays stored in packages; available stock is now derived from one total-pieces figure (Pcs = total pieces, Box = floor(totalPcs / unitSize)), removing float drift (e.g. 4.9999 boxes showing 4). Checkout deduction already uses exact pieces/unitsPerPackage for Pcs and qty packages (= qty x unitSize pieces) for Box, so it is unchanged.
	- Validation: pos-cart-utils and piece-pricing jest tests pass.

- [x] Skipped: create initial stock during product creation
	- Files: none changed in code (audit only).
	- Decisions: product creation remains strictly master-data only and creates no stock or stockmovements; stock is managed exclusively through Goods Receive (GRN). No initial-stock logic was added.
	- Validation: no code change; no tests needed.

- [x] UI/Print: show unit in GRN product name and add Dozen unit option
	- Files: backend GRN print response, unit master API and seeder; frontend GRN print page; inventory, seeder, and GRN tests.
	- Decisions: printable product names append the unit abbreviation in brackets (e.g. `Rice [box]`); seed and expose `Dozen (doz)` through the existing dynamic product unit dropdown.
	- Validation: focused backend tests pass (3 suites, 24 tests); frontend production build passes.

- [x] Logic: disable low stock notifications for Central Warehouse while keeping alerts active for outlets
	- Files: `backend/services/dashboardService.js`, dashboard/role-dashboard/notifications integration tests.
	- Decisions: `lowStockAlerts` (used by dashboards and notifications) now counts stock only per OUTLET location and ignores CENTRAL; alerts include `locationId`/`locationName`.
	- Validation: full backend jest passes except dbBackup (mongodb-memory-server fails to start in this environment).

- [x] Fix: format low stock alert quantities as integers and exclude warehouse
	- Files: `backend/services/notificationService.js`
	- Decisions: notification text floors quantity (`7.9 left` -> `7 left`); Central Warehouse exclusion already enforced in `lowStockAlerts`.

- [x] Feature: add dynamic low stock threshold settings and fix detailed unit display in alerts
	- Files: Settings model/controller (lowStockThreshold), ackend/services/dashboardService.js, notification/role-dashboard services, settings form/fields, dashboard screen, dashboard/notification/role-dashboard tests.
	- Decisions: global threshold (main units, default 10) set in Settings; query param still overrides. Alerts fire only when outlet stock is strictly below threshold; Central Warehouse excluded. Alerts carry quantityLabel (e.g. 7 Box 90 Pcs) from unit name and unitsPerPackage; notification text uses it.
	- Validation: full backend jest passes (43 suites, 253 tests).

- [x] Feature: add settings toggle for Central Warehouse low stock notifications
	- Files: Settings model/controller (centralWarehouseLowStockEnabled, default false), backend/services/dashboardService.js, settings-fields.jsx, settings-form.jsx, dashboard.integration.test.js.
	- Decisions: toggle read dynamically in lowStockAlerts (used by dashboard and notifications); off = Central Warehouse stock is not checked at all, on = same threshold rule as outlets.
	- Validation: full backend jest passes (43 suites, 254 tests).

- [x] Feature: add vendor-wise product filtering and detailed stock statement
	- Files: frontend/src/app/inventory/products/page.jsx (Vendors dropdown filter), backend/services/vendorSettlementService.js, backend/models/VendorStatement.js, vendor-statement-document.jsx, vendor-settlements.integration.test.js.
	- Decisions: statements and ledger now carry per-product opening/receipts/sales/returns/closing, sales value and stock value at vendor price; quantities rounded to 3 decimals and money to 2.
	- Validation: backend jest passes except pre-existing dbBackup.test.js failures (unrelated).

- [x] Feature: update product filter to use vendor Probashi ID input
	- Files: frontend/src/app/inventory/products/page.jsx (Vendors dropdown replaced by Vendor Probashi ID input with datalist autocomplete).
	- Decisions: exact, case-insensitive match on vendor memberId (Probashi ID) resolved client-side from the vendors list; unknown ID shows no products; empty input shows all.
	- Validation: frontend-only change, no backend/test changes.

- [x] Feature: add vendor view details modal with comprehensive stock sales invoice generation
	- Files: backend/services/vendorOverviewService.js, backend/controllers/vendorOverviewController.js, backend/routes/vendorRoutes.js (GET /api/vendors/:vendorId/overview), vendor-overview.integration.test.js, frontend/src/app/vendors/[vendorId]/page.jsx, components/vendors/vendor-overview.jsx, vendor-statement-invoice.jsx, vendor-format.js, vendor-directory-page.jsx (View Details column).
	- Decisions: a details page (not modal) at /vendors/[vendorId]; stock split warehouse (CENTRAL) vs outlets from stockmovements; sold/payable are net of returns from the vendor ledger within the optional date range; stock is always current; printable invoice is hidden on screen and shown via print CSS.
	- Validation: new jest suite and vendor-settlements pass; next build passes.

- [x] UI: format vendor stock quantities using box-dozen-pcs unit representation instead of decimals
	- Files: backend/services/vendorOverviewService.js and vendorSettlementService.js (rows now carry unitsPerPackage, packageUnitName), frontend/src/components/vendors/vendor-format.js (productStock, totalStock), vendor-overview.jsx, vendor-statement-invoice.jsx.
	- Decisions: reuses stockText/formatStock from services/stock-units.cjs (same as POS and Stock Count); totals are formatted only when all products share one pack ratio, otherwise plain number. Saved monthly statement documents unchanged.
	- Validation: vendor jest suites pass.
- [x] UI: fix available stock summary card to avoid decimal float values
	- Files: frontend/src/components/vendors/vendor-format.js (totalStock now sums per-product fields grouped by pack ratio and formats each group as Box/Dozen and Pcs, joined by ' + '), vendor-overview.jsx, vendor-statement-invoice.jsx.
	- Validation: syntax check only.
- [x] UI: simplify vendor details view by keeping only active products summary and core stock columns
	- Files: frontend/src/components/vendors/vendor-overview.jsx (summary now only 'Active products'; Products table drops 'Sold' and 'Valuation'). Printed statement invoice unchanged.
	- Validation: visual/syntax check only.

- [x] Fix: resolve outlet transfer permission check error for operation manager role
	- Files: backend/middlewares/authMiddleware.js and controllers/authController.js (role permissions now run through expandPermissions, so page-level inventory.transfers:write grants stock:transfer:write/receive/read even on roles saved without legacy flags), frontend/src/store/auth-slice.js (refreshSession thunk), frontend/src/components/common/app-shell.jsx (re-reads /auth/me on focus and every 60s).
	- Decisions: route guards already used stock:transfer:* keys matching the catalog; backend loads role permissions from the DB per request (no JWT claims), so only the frontend session was stale.
	- Validation: backend jest 44 suites pass.

- [x] Fix: resolve permission middleware key mismatch and stale JWT access check for inventory stock routes
	- Files: backend/utils/stockAdjustments.js (hasGlobalStockAccess, canManageLocation), controllers/stockAdjustmentController.js, stockCountController.js, stockTransferController.js, frontend/src/app/roles/manage/page.jsx (dispatches refreshSession after saving a role).
	- Decisions: route permission keys already match the catalog and auth loads role permissions from the DB per request. The remaining 403 'Insufficient role permissions' came from controllers hard-coding role names; custom roles are now allowed by permission and scoped to their assigned location (global roles or '*' see all).
	- Validation: stock jest suites pass (13 tests).
- [x] Refactor: disable strict user location check and enforce pure role-based access control
	- Files: backend/utils/stockAdjustments.js, controllers/stockAdjustmentController.js, stockCountController.js, stockTransferController.js, services/posCheckoutService.js (body.outletId honored for any authorized user), tests/stock-transfer.integration.test.js, frontend stock-counts/stock-adjustments/stock-transfers pages.
	- Decisions: user.locationId is ignored for stock counts, transfers and adjustments; only route permission guards apply. Location dropdowns list all active warehouses and outlets and are no longer locked or defaulted to the user's location.
	- Validation: backend jest 44 suites pass.

- [x] Fix: format stock report units, attach missing units in vendor details, and remove unit size column
	- Files: frontend/src/app/inventory/products/page.jsx (remove Unit size column), frontend/src/services/stock-units.cjs (label and round single-unit quantities), frontend/src/components/reports/report-screen.jsx (format stock movement and low-stock values), backend/services/salesStockReportService.js (include product unit metadata), related formatter and report integration tests.
	- Decisions: stock quantities use the shared box/dozen-and-pieces formatter; ratio-1 quantities use the product's primary unit label, defaulting to Pcs.
	- Validation: formatter tests (10) and report integration tests (8) pass; frontend production build passes. Full frontend test run has one existing i18n translation assertion failure listing Vendor Probashi ID, Print Statement / Generate Invoice, Opening, Closing, Sales value, and Stock value.
- [x] UI mobile responsiveness
	- Files: frontend/src/app/globals.css (mobile rules), layout.jsx (viewport), xprinter-print.css, plus table/form components that had hardcoded min-w-[Npx] widths.
	- Decisions: existing drawer sidebar kept; header actions compact below 640px; tables scroll horizontally (min-width max-content); modals become bottom sheets on mobile; inputs/buttons 44px tap targets; form grids go single column; hardcoded pixel widths removed.
	- Validation: frontend production build passes; no manual device testing done.
- [x] UI: shorten header language buttons to EN and BN
	- Files: frontend/src/i18n/translate.js (short codes), frontend/src/components/common/language-switcher.jsx (EN/BN badges with full-name aria-label/title), frontend/src/app/theme.css and globals.css (tighter switcher spacing, header title ellipsis/min-width).

- [x] Feature: non-member vendor registration and required field asterisks
	- Files: Vendor membership type and vendor-code counter model/service; optional Probashi ID validation and conditional verification; vendor directory, product selection, ledger, statements, payouts, reports, and vendor detail identity handling; shared Input/Select required markers; Form A/KYB required markers, notes, translations, and regression tests.
	- Decisions: Keep the unique memberId index compatible with existing databases; non-members receive an atomic VND code stored as both the vendor identifier and persistent vendorCode, while memberId remains optional in the API and responses. Existing vendors without membershipType default to Probashi member. No migration was run.
	- Validation: Full backend Jest suite passes (53 suites, 398 tests); frontend production build passes; vendor identity tests pass (3). Frontend suite is 48/49 due the existing untranslated goods-receive literals: “Create, review, approve, and print goods receipts for your location.”, “Receive location”, and “Company direct purchase (parcel)”.
	- Decisions: full labels kept in LANGUAGES for accessibility; no automated tests run.
- [x] UI: make EN and BN language toggle buttons more compact and slim
	- Files: frontend/src/app/theme.css and globals.css (.language-switcher/.language-option).
	- Decisions: padding 2px 8px (6px on small screens), font-size 11px, rounded 6px, mobile min-height 28px; no automated tests run.
- [x] UI: fix table width constraints for desktop view to span full width
	- Files: frontend/src/app/globals.css (.table-wrap/.table-scroll/.ui-table width:100%, .page-content max-width none).
	- Decisions: root cause was .ui-table lacking width:100% (min-width max-content override); tables still scroll horizontally when wider than viewport; no automated tests run.

- [x] Fix: resolve form state reset and input wipe issue in add product modal
	- Files: frontend/src/components/inventory/product-form-modal.jsx, quick-add-category-modal.jsx, quick-add-unit-modal.jsx.
	- Decisions: product form initialization now runs only when the modal opens; catalog loading is independent of form state and uses stable permission dependencies. Quick-add controlled inputs use functional state updates, preserving the parent form while sub-modals open or close.
	- Validation: frontend production build passes; frontend tests pass 21/22, with the existing i18n translation assertion failure for six unrelated literals.

- [x] UI: barcode and label page mobile responsiveness
	- Files: frontend/src/app/inventory/barcodes/page.jsx, frontend/src/app/globals.css.
	- Decisions: stacked search/scanner, forms, and full-width action buttons on mobile; 44px touch targets under 640px; label preview grid no longer overflows narrow screens; print styles unchanged.
	- Validation: frontend production build.
	- Follow-up: xl grid columns use minmax(0,...) so cards cannot overflow, table wrapper no longer uses negative margins, compact table cell padding and wrapping on mobile, smaller mobile heading, wrapping action buttons.
- [x] UI: fix mobile layout stacking and overlapping for print and export action buttons
	- Files: frontend/src/app/inventory/barcodes/page.jsx.
	- Decisions: action group is flex-col gap-2 w-full on mobile, row/wrap right-aligned from sm; each button w-full with min-h-11 touch size on mobile, auto width on desktop.
- [x] UI: fix printable preview container overflowing outside screen bounds on mobile
	- Files: frontend/src/app/inventory/barcodes/page.jsx.
	- Decisions: preview grid wrapped in w-full min-w-0 max-w-full overflow-x-auto (print:overflow-visible); page section gets min-w-0 max-w-full.
- [x] UI: fix mobile overflow and stack layout for product catalog and label batch sections
	- Files: frontend/src/app/inventory/barcodes/page.jsx, frontend/tests/barcode-mobile-layout.test.mjs.
	- Decisions: constrain the page grid and cards, keep the catalog table horizontally scrollable, and stack full-width search, scanner, batch fields, and actions on mobile; retain the desktop layout.
	- Validation: 8 focused frontend tests and the production build pass; browser checks with mocked products covered 320, 375, 639, 640, 768, and 1280px, including search, a populated batch, and scanner dialog sizing.
- [x] CI: add GitHub Actions workflow for automated build and test
	- Files: `.github/workflows/ci.yml`.
	- Decisions: run backend tests and frontend production build with Node.js 20 on pushes and pull requests targeting `main`; pass `secrets.MONGODB_URI_TEST` to the backend as `MONGODB_URI`; do not deploy.
	- Validation: backend tests and frontend production build pass locally.

- [ ] P1 User location
	- Files: user and role APIs/models, authentication and location-scope middleware, stock adjustment helpers, role/user administration screens, seeder, Bengali labels, and focused tests.
	- Decisions: require a role-compatible location for non-admin user writes; Super Admin is unrestricted and has no location; keep location IDs in existing fields, include location details separately, and do not mount the new scope middleware on existing routes. Stock adjustment/count creation and count posting enforce assignment; their list routes remain unchanged. Seeder no longer backfills users.
	- Validation: backend suite and frontend build pass; focused frontend location tests pass. Full frontend tests retain a pre-existing i18n failure for six unrelated missing translations. The configured database has no non-Super-Admin users without a location; no migration was run.

- [x] P2 Outlet GRN
	- Files: backend GRN/stock routes and controllers, enforceLocationScope, goods-receive integration tests, frontend warehouse and GRN screens/services.
	- Decisions: location-locked users create, edit, view, approve, and reject GRNs only at their assigned active location; Super Admin can select active locations. Outlet direct company purchases and vendor purchases both create GRNs. Approval continues to atomically create GRN StockMovement lines at the GRN warehouseId; stock remains movement-derived.
	- Validation: backend Jest passes (44 suites, 267 tests); focused GRN suite passes (15 tests); frontend production build passes.

- [x] P3 POS scope
	- Files: enforceLocationScope and POS routes/services; VendorLedger locationId; POS checkout, sales history, returns, and shift screens/services; POS outlet selector; focused POS integration tests.
	- Decisions: all POS operations use the middleware-assigned active OUTLET; locked users cannot override their location, warehouse/inactive assignments are rejected, and Super Admin selects an outlet. Orders, stock movements, vendor ledger lines, returns, history, and shift reports use the same outlet.
	- Validation: backend Jest passes (44 suites, 274 tests); frontend production build passes. Frontend tests remain 28/29 due to nine existing untranslated UI literals unrelated to POS scope.

- [x] P4 Dashboard
	- Files: location-scoped dashboard API/services and tests; Super Admin header location switcher using GET /api/locations; location-aware dashboard requests and Bengali labels.
	- Decisions: dashboard scope comes from req.locationId; All includes active central/outlet locations, and location-locked users cannot override their assignment. Orders, stock movements, expenses, vendor ledger, trends, role dashboards, and recent activity are location-filtered; statement payables are allocated by vendor ledger share within each statement period. Stock movements stay grouped by warehouseId, so transfers update each location without being counted as sales. Super Admin selection persists in sessionStorage across pages; other users see their login-payload location read-only.
	- Validation: full backend Jest passes (45 suites, 281 tests), including direct per-location calculations, additive All totals, and locked-user override coverage; frontend production build passes.

- [x] P4b All-locations view
	- Files: Role.canViewAllLocations setting, Super Admin role editor checkbox, auth login/me payloads, read-only location scope, dashboard and sales-history selectors, and focused role/auth/location tests.
	- Decisions: New roles default to false; existing role values are not migrated. Super Admin always views all locations. The setting does not grant page permissions or change write scoping; the existing Central Warehouse stock-count exception remains. Dashboard location selection remains shared in sessionStorage; sales history defaults to All active outlets.
	- Validation: backend Jest passes (45 suites, 286 tests); frontend production build passes; frontend tests remain 28/29 due to nine existing untranslated UI literals in unrelated screens; git diff --check passes.

- [x] P5 Stock scope
	- Files: location-scope middleware and stock helpers/controllers/routes; location-filtered transfer workflow; stock count and adjustment screens; Central Warehouse Stock scope; new Outlet Inventory API/screen and navigation; optional product SKU support; role permission mapping; integration tests.
	- Decisions: outlet users remain locked to their assigned location; central users may view active locations and create/post counts there, while adjustments, GRNs, transfers, and POS remain location-locked. Transfer reads/actions are restricted to source/destination locations. All stock totals and count differences use StockMovement rows by warehouseId; count posting audit metadata records postedBy and warehouseId.
	- Validation: backend Jest passes (44 suites, 279 tests); frontend production build passes. Frontend tests remain 28/29 due to nine pre-existing untranslated UI literals outside this change.

- [x] P3 fix Super Admin POS checkout
	- Files: POS checkout stock query and integration tests.
	- Decisions: cast the checkout warehouseId to ObjectId to match StockMovement storage and the POS availability query; keep Super Admin outlet selection in the selectedOutletId query parameter consumed by scope middleware; keep locked cashier scope unchanged. Stock errors identify the product and show available package/piece quantity.
	- Validation: backend Jest passes (46 suites, 323 tests); frontend production build passes. Frontend tests remain 28/29 due to nine pre-existing untranslated UI literals unrelated to this change.

- [x] A Oversight, transfer receipt and UI lock
	- Files: location-scoped stock and POS routes/controllers/services; integration tests; GRN, adjustment, count, transfer, return, shift and sales-history screens; shared location filters and badges.
	- Decisions: Super Admin and `canViewAllLocations` users select active locations on reads; All omits the location query parameter. Other users remain scoped to their assigned location. Writes remain location-locked except the existing Central Warehouse stock-count rule and the permitted all-location transfer-receipt exception. Transfer reads honor a selected location, and receipt output/audit records the confirmer and destination.
	- Validation: backend Jest passes (46 suites, 332 tests); frontend production build passes. Frontend tests pass 28/29; the remaining existing i18n assertion reports eight untranslated literals, including goods-receive and unrelated UI text. `git diff --check` passes.

- [x] B Adjustment Box and Pcs, product edit, toast, payroll table
	- Files: Stock adjustment Box/Pieces conversion and register formatting; product edit modal and update API validation; populated cashier names in sales history; vendor registration and KYB success toasts; responsive Salary Sheet table and mobile cards.
	- Decisions: adjustment values continue through existing StockMovement package quantities and posting rules; no Stock Adjustment print view exists in the app to update. Product updates reject stock-related fields and preserve price history/audit checks.
	- Validation: backend Jest passes (46 suites, 337 tests); focused stock conversion tests pass (13); frontend production build passes.

- [x] S1 Work shifts and roster
	- Files: Employee work-location/employment fields and login-link validation; WorkShift and RosterEntry models; outlet-scoped shift and roster APIs; Work Shifts and weekly Shift Roster screens with mobile cards; role-permission matrix entries; overlap, duplicate, location, self-view, copy, and audit tests.
	- Decisions: Keep cashier Shift / Day Close unchanged; only Super Admin may write outside the assigned location; permissions are added but not granted automatically.
	- Validation: backend Jest passes (47 suites, 344 tests); frontend production build passes. Frontend tests remain 28/29 because of nine pre-existing untranslated strings outside this change.

- [x] S2 Attendance, summary and report
	- Files: AttendanceRecord model and location-scoped self/manager APIs; attendance screen and header clock control; late-grace setting and Attendance permission; reference-only monthly payroll summaries; Attendance Report page-level read/write permissions for the page and Excel/PDF exports; payroll summary permission checks; attendance, settings, payroll, report, and permission tests.
	- Decisions: Self punch times come only from the server clock; late grace defaults to 10 minutes; absences are derived from ended roster shifts and never stored as attendance records. Payroll summaries are calculated from attendance data for reference only and do not alter monthly salary or deductions; they require payroll access plus Attendance read. Attendance Report uses its own page permission and retains accounting location scoping.
	- Validation: backend Jest passes (48 suites, 357 tests); frontend production build passes. Frontend tests pass 29/30; the known untranslated-string check still fails on nine pre-existing strings outside this change. Route-security checker accepts the self-status endpoint as authenticated self-service and still reports the pre-existing notifications route response.

- [x] T Transfer challan
	- Files: Transfer carrier fields and challan print/audit endpoints; Code 128 barcode output; three-copy A4 challan; outlet challan scan lookup; `showPricesOnChallan` setting and focused tests.
	- Decisions: Challan number uses the existing transfer number (uppercase final eight ID characters); prices are hidden by default; each print job generates Warehouse, Carrier, and Outlet copies; reprints increment the transfer print count and create a PRINT audit entry. Transfer and challan access remains location-scoped, with the documented all-location role exception for printing.
	- Validation: backend Jest passes (48 suites, 361 tests); frontend production build passes. Frontend tests pass 29/30; the remaining failure is the existing Bengali translation assertion for nine unrelated strings.

- [x] BC Barcodes and vendor copies
	- Files: Vendor-scoped primary/extra barcodes and source, PB- internal barcode generation, FIFO POS vendor selection, vendor-copy flows for Products and GRN, vendor-aware stock/search displays, label filtering/output, dry-run migration, and focused tests.
	- Decisions: Internal barcodes use the reserved `PB-` prefix; check-digit errors warn but do not block manufacturer codes; POS choice follows the oldest positive GRN/transfer-in lot. The migration defaults to dry run and has not been run against any database.
	- Validation: Backend Jest passes (51 suites, 375 tests); frontend production build passes. Frontend tests pass 31/32; the remaining failure is the existing i18n assertion for nine untranslated strings. `git diff --check` passes.

- [x] Searchable vendor input in Add vendor copy
	- Files: Shared `vendor-autocomplete.jsx` used by Add New Product and the Add vendor copy modal; product-group vendor-copy exclusions and focused frontend utility tests.
	- Decisions: Add vendor copy keeps editable prefills for vendor price and MRP, excludes the source/current vendor and vendors already represented in the same product group, and reports a clear duplicate-vendor message. No billEngine or database migration changes.
	- Validation: Frontend production build passes. Focused vendor-copy tests pass; the full frontend suite passes 33/34, with the remaining i18n failure limited to eight unrelated existing untranslated literals. No database migration was run.

- [x] O Offline POS
	- Files: POS service worker and app shell; IndexedDB catalog/offline bill queue; shared-engine offline billing and receipts; offline-session and POS-lock settings; idempotent backend sync, catalog snapshots, and sale-time cashier shift totals; focused backend and frontend tests.
	- Decisions: Offline bills use client UUIDs, per-outlet reserved number ranges, and FIFO sync; sync retries return the existing order, while sold bills that overdraw stock are saved with review flags and matching stock/vendor ledger entries. Offline wallet payment requires the General Settings flag; offline sessions cache no passwords and expire within the configured maximum of 24 hours. No database migration was run.
	- Validation: Backend Jest passes (52 suites, 379 tests); frontend production build passes. Frontend tests pass 36/37; the remaining existing i18n assertion reports nine unrelated untranslated strings.

- [x] O1 Offline wallet payment with deferred verification
	- Files: Offline wallet settings and cached catalog controls; offline POS payment, receipt, and sync result; wallet verification fields and async verifier; audited Finance reconciliation list/retry; cashier shift pending count and amount; focused backend and frontend tests.
	- Decisions: Offline wallet payments remain full-tender bills, use cached wallet discount rules and a configurable per-bill maximum, and require a typed member ID and Probashi reference. Sync saves the order without a Probashi request, then starts verification after the response; unavailable checks stay pending for manager retry. Verification never reverses sales and does not change revenue or bill pricing. No database migration was run.
	- Validation: Backend Jest passes (53 suites, 385 tests); frontend production build passes; focused offline POS tests pass (5/5). Frontend tests pass 38/39; the remaining existing i18n assertion reports nine unrelated untranslated strings.

- [x] O1a Optional member ID and reference for offline wallet
	- Files: Default-off General Settings requirement; conditional POS inputs and checkout validation; optional blank wallet identifiers in offline sync; `unverifiable` post-sync state and Finance list totals; cashier shift regression coverage.
	- Decisions: When identifier enforcement is off, empty values are omitted from synced orders and verification marks them `unverifiable` without calling Probashi. Enabled enforcement still requires both fields. The wallet amount limit and receipt pending line are unchanged. No database migration was run.
	- Validation: Full backend Jest passes (53 suites, 390 tests); frontend production build passes; focused offline POS tests pass (6/6). Frontend-wide tests retain the existing i18n failure for nine untranslated strings.

- [x] O1b Remove member ID and reference from offline wallet
	- Files: Removed cashier identifier inputs and setting; omitted identifiers from new offline queue payloads and receipts; initialized synced wallet bills as `unverifiable`; added selected-date offline wallet amount totals and outlet detail to Finance.
	- Decisions: Legacy queued identifier fields remain accepted for sync compatibility but are not stored or used. New offline wallet bills never trigger automatic Probashi verification. The existing offline-wallet permission and per-bill maximum remain unchanged. No database migration was run.
	- Validation: Full backend Jest passes (53 suites, 390 tests); frontend production build passes; focused offline POS tests pass (6/6). Frontend-wide tests retain the existing i18n failure for nine untranslated strings.

- [x] Receipt in Sales History and main logo
	- Files: Added scoped and audited receipt reprints from bill rows and bill details; shared POS invoice layout and stored-order receipt builder; thermal monochrome static logo.
	- Decisions: Receipts use saved order totals and payment/line snapshots, mark all history opens `COPY - Reprint`, and audit actor, timestamp, and order. The service worker precaches `/logo.jpeg?v=2` for offline branding. No database migration was run.
	- Validation: Backend Jest passes (53 suites, 392 tests); receipt builder tests pass (4/4); frontend production build passes. Full frontend tests pass 43/44; the remaining existing i18n assertion reports nine unrelated untranslated strings.

- [x] All inventory view and vendor columns
	- Files: Location-specific all-inventory stock API and access tests; vendor name/brand stock fields; dedicated Central Warehouse stock API; Outlet Inventory and Central Warehouse table updates.
	- Decisions: All-inventory rows remain separate per active location and product; only Super Admin and `canViewAllLocations` users can request all locations. Central Warehouse reads resolve an active `CENTRAL` location server-side. Stock calculations and movement records are unchanged; no database migration was run.
	- Validation: Backend Jest passes (53 suites, 401 tests); frontend production build passes.

- [x] Fix duplicate notifications
	- Files: `backend/services/notificationService.js` and notification integration tests; `frontend/src/components/common/notification-bell.jsx`, `frontend/src/services/notification-state.cjs`, and its focused test.
	- Decisions: Low-stock alerts are identified by product and location; notification groups de-duplicate by type-qualified ID. The bell normalizes each replacement response, keeps the newest copy and unread state, and counts each ID once. Notifications are pending actions; there is no read/mark-as-read model or endpoint. No database migration was run.
	- Validation: Backend Jest passes (53 suites, 402 tests); frontend production build passes; focused notification test passes. Full frontend tests retain one existing i18n assertion failure for three untranslated goods-receive strings.

- [x] Collision-safe internal product barcodes
	- Files: `backend/models/ProductBarcodeCounter.js`, product barcode generation and collision helpers, product create/update and vendor-copy validation, barcode form source/warning/conflict handling, and focused backend/frontend tests.
	- Decisions: New blank codes use an atomic 10-digit serial in the reserved `29` range with an EAN-13 check digit; lookup checks primary, extra, and indexed codes across all owners, treating UPC-A and leading-zero EAN-13 as equivalent. Typed/scanned codes remain manufacturer codes; legacy PB fallback and the per-vendor unique index remain unchanged. No migration was run.
	- Validation: Backend Jest passes (53 suites, 412 tests); frontend build passes; focused barcode tests pass (9/9). Full frontend tests retain one existing i18n assertion failure for three untranslated goods-receive strings.

- [x] Fix modal stacking for receipt
	- Files: Shared modal portal/stack and lifecycle handling; invoice, hold-sale, and held-bills dialogs use the shared mechanism; modal stack order test.
	- Decisions: Each modal has its own increasing layer and backdrop; only the top modal handles Escape/outside clicks. Body scroll is locked until the last modal closes, and focus is restored to the opener. Receipt printing remains scoped to the receipt with the existing 58 mm and 80 mm sizes. No database migration was run.
	- Validation: Frontend production build passes; modal stack test passes. Full frontend test run passes 52/53; the existing i18n test fails for three untranslated goods-receiving strings.

- [x] Fix receipt logo path
	- Files: Shared public receipt-logo path module; receipt modal image loading; service worker logo precache; focused public-asset test.
	- Decisions: Receipt preview and print use `/brand/receipt-logo.png?v=2` with no missing-path probes; the service worker caches the path module and receipt logo for offline printing. Existing monochrome conversion, centering, and 58 mm/80 mm width limits remain unchanged. No database migration was run.
	- Validation: Frontend production build passes; receipt-logo asset test passes. Full frontend tests pass 53/54; the existing i18n test fails for three untranslated goods-receive strings.

- [x] Offline POS only for cashier and outlet manager
	- Files: Shared `isOfflinePosUser` helper; POS/offline session/catalog/queue/held-bill guards; POS outlet and error handling; app-shell network badge and attendance widget; focused frontend tests and Bengali translations.
	- Decisions: Offline POS is enabled only for a fixed-outlet Cashier, Outlet Cashier, or Outlet Manager who is not Super Admin and is not allowed to view all locations. Other users get no offline catalog, session, queue, or offline holding behavior and see one offline-POS access message. Fixed-outlet users use their login outlet without fetching the outlet list. API connection failures set the global badge Offline and attendance status fails silently.
	- Validation: Backend Jest passes (53 suites, 412 tests); frontend production build passes; frontend tests pass 57/57. No database migration was run.

- [x] Professional offline screen for POS
	- Files: Shared POS screen-state decision and offline health monitor; reusable light/dark OfflineState card for POS and app-shell fallback; auth restore/session expiry handling; POS outlet retry; Bengali translations and focused frontend tests.
	- Decisions: Permission denial is shown only after online user data loads; eligible users with a valid offline session retain selling access, while expired sessions require sign-in. Offline screens poll `/api/health`, respond to browser reconnects, and retry account/outlet loading without a full reload. No database migration was run.
	- Validation: Backend Jest passes (53 suites, 412 tests); frontend production build passes; frontend tests pass 59/59.

- [x] O1c Offline wallet bills without verification messages
	- Files: Offline POS sync and receipt; plain finance list of offline wallet bills; regular wallet tender shift totals; reconciliation filtering; focused backend and frontend regression tests.
	- Decisions: Offline wallet orders sync idempotently as normal Wallet bills and never invoke member verification or Probashi reports. Manager list shows bill, date/time, outlet, cashier, and amount with a selected-date total; old verification fields remain readable but are omitted from bill outputs. Offline wallet bills stay out of online reconciliation and expected cash. The offline payment setting and per-bill maximum remain. No database migration was run.
	- Validation: Backend Jest passes (53 suites, 413 tests); frontend production build passes; frontend tests pass 60/60.

- [x] Offline landing for cashier and outlet manager
	- Files: Exact POS-permission/outlet eligibility helper; Cache Storage offline profile lifecycle; pure service-worker navigation decision and cached POS assets; offline app-shell routing, toast, disabled sidebar entries; focused eligibility/navigation tests.
	- Decisions: Eligibility requires POS permission, exactly one OUTLET location, and neither Super Admin nor all-location access. The service worker redirects valid sessions to cached POS, shows sign-in required for expired or missing profiles, and keeps the existing offline card for ineligible users. The profile stores only user/outlet display details and session expiry; logout clears it. No database migration was run.
	- Validation: Backend Jest passes (53 suites, 413 tests); frontend tests pass 67/67; frontend production build passes; all 20 static POS asset references exist in the build output.

- [x] Fix frontend Docker build: no backend imports
	- Files: Frontend-local CommonJS copies of `billEngine` and `piecePricing`; offline POS billing imports updated; frontend tests for module drift and backend import paths.
	- Decisions: The bill engine and piece-pricing module now exist in both backend and frontend; a drift test compares normalized file contents and tells developers to re-copy changed modules. Frontend source must not import paths containing `/backend/`. Backend originals remain unchanged. No database migration was run.
	- Validation: Frontend tests pass (69/69); backend Jest passes (53 suites, 413 tests); normal frontend build and frontend-only isolated `npm ci` + production build pass with no backend folder beside the copy. The temporary directory was removed.

- [x] Thermal browser print for 38x25 and 32x18 labels
	- Files: `frontend/src/app/inventory/barcodes/page.jsx`, `frontend/src/app/inventory/barcode-print.css`, `frontend/src/components/pos/xprinter-print.css`, `frontend/src/services/barcodeEngine.js`, and focused browser-print tests.
	- Decisions: Browser labels use the selected physical page size and print one label per page, preserving copy order; the data-driven size dropdown keeps existing sizes and includes 38x25 and 32x18. Receipt print stays scoped to the 58mm/80mm receipt width with automatic height. No Bluetooth printing added.
	- Validation: Focused barcode browser-print tests pass (2/2); frontend production build passes.

- [x] Printer byte builders for labels and receipts
	- Files: `frontend/src/services/barcodeEngine.js`, `frontend/src/services/receipt-escpos.cjs`, and `frontend/tests/printer-bytes.test.mjs`.
	- Decisions: TSPL bytes preserve label batch order with one counted `PRINT n,1` job per item and support 38x25/32x18 mm. Receipt canvas output uses 384/576 dots and ESC/POS `GS v 0` bands of at most 128 rows. No Bluetooth integration added.
	- Validation: Focused printer byte-builder tests pass (4/4); frontend production build passes.

- [x] Web Bluetooth print for BLE printers
	- Files: `frontend/src/services/webBluetoothPrint.js`, `frontend/src/components/common/bluetooth-print-button.jsx`, barcode and POS invoice print views, and `frontend/tests/web-bluetooth-print.test.mjs`.
	- Decisions: Secure-context Web Bluetooth discovers the first writable characteristic, remembers the device/characteristic and per-device paper mode, and sends existing TSPL label or ESC/POS receipt bytes in 100-byte chunks with 20-byte fallback and reconnect/resume. A missing write port offers a copyable service report.
	- Validation: Frontend tests pass (79/79); the requested frontend production build passes.

- [x] Connect Bluetooth on print screens
	- Files: `frontend/src/services/webBluetoothPrint.js`, `frontend/src/components/common/bluetooth-print-button.jsx`, and `frontend/tests/web-bluetooth-print.test.mjs`.
	- Decisions: Bluetooth has an explicit connect/status flow with saved-device reconnect through `getDevices()` where supported. Connection status follows `gatt.connected` and `gattserverdisconnected`; Bluetooth print asks to connect if needed, while browser and USB print controls remain unchanged.
	- Validation: Targeted Web Bluetooth tests pass (9/9); frontend production build passes.

- [x] Fix receipt browser print CSS
	- Files: `frontend/src/components/pos/invoice-modal.jsx`, `frontend/src/components/pos/xprinter-print.css`, and `frontend/tests/receipt-print.test.mjs`.
	- Decisions: Receipt printing selects a named 58mm or 80mm page with zero margins and automatic height; only the receipt is visible, and the 80mm default is preserved.
	- Validation: Receipt print stylesheet tests pass (2/2); frontend production build passes.

- [x] Fix blank receipt print
	- Files: `frontend/src/components/pos/invoice-modal.jsx`, `frontend/src/components/pos/xprinter-print.css`, and `frontend/tests/receipt-print.test.mjs`.
	- Decisions: Render a separate body-level receipt portal for printing; keep the modal preview intact and print only the visible invoice/barcode container at the selected paper width.
	- Validation: Receipt print stylesheet tests pass (2/2); frontend production build passes.

- [x] BT-1 Bluetooth TSPL bitmap print
	- Files: `frontend/src/services/bluetooth-raster-print.cjs`, `frontend/src/services/webBluetoothPrint.js`, `frontend/src/components/common/bluetooth-print-button.jsx`, and focused Bluetooth/printer byte tests.
	- Decisions: Bluetooth labels use TSPL `DIRECTION 1` plus `BITMAP` output aligned to the USB label coordinates and existing X/Y offsets; `TEXT` and `BARCODE` commands are excluded. Send is immediate on the first tap, with no delay, reconnect resume, or write retry, and every send attempt/result is console logged with ISO time and byte count.
	- Validation: All 102 frontend tests pass and the frontend production build passes. One 38x25 1-copy raster label payload measures 7688 bytes.

- [x] Label landscape print for 38x25
	- Files: `frontend/src/app/inventory/barcodes/page.jsx`, `frontend/src/app/inventory/barcode-print.css`, and `frontend/tests/barcode-print.test.mjs`.
	- Decisions: Use named landscape print pages for 38x25 and 32x18 labels, enforce one full-size label per page with horizontal text, and show the browser print orientation/paper guidance.
	- Validation: Focused barcode browser-print tests pass (2/2); frontend production build passes.

- [x] Two line product name on labels
	- Files: `frontend/src/services/barcodeEngine.js`, `frontend/src/app/inventory/barcodes/page.jsx`, `frontend/src/app/globals.css`, `frontend/src/app/inventory/barcode-print.css`, and `frontend/tests/barcode-print.test.mjs`.
	- Decisions: Keep full product names for browser labels, clamp names over 40 characters to two word-wrapped lines, reserve fixed name-block height for 38x25 and 32x18 labels, and retain the barcode and price.
	- Validation: Focused barcode browser-print tests pass (3/3); frontend production build passes.
- [x] Up to four vendor settlement cycles
	- Files: Settings model/controller/routes, settlement schedule history and job, settings form and bilingual period preview, and focused schedule/API/model tests.
	- Decisions: Supports 1–4 ordered cutoff days. Super Admin schedule changes are audited with old/new values and activate at the next cutoff under the prior schedule; statements already generated are immutable. Users with settings permissions can save unrelated settings without changing the saved schedule. Legacy settings use the existing schedule behavior; no database migration or statement amount/payout calculation changes.
	- Validation: Backend tests pass (54 suites, 433 tests); frontend tests pass (86 tests); frontend production build passes, including isolated frontend-only `npm ci` and build. npm ci reports 3 dependency vulnerabilities; no dependency changes were made.

- [x] Vendor transaction summary
	- Files: Extended vendor overview aggregation/API and location scoping; added a permission-gated, responsive summary with stock, earnings, settlements, outlet breakdown, trend, activity, Bengali translations, supporting indexes, and focused API/e2e/UI translation tests.
	- Decisions: Sales/returns and vendor earnings use posted ledger/order/return snapshots; statements and payouts remain company-wide; stock-only viewers receive no monetary or payout fields. Read-only only; no accounting writes or database migrations.
	- Validation: Backend Jest passes (54 suites, 437 tests); frontend tests pass (87 tests); frontend production build and isolated frontend-only `npm ci` + build pass.

- [x] Fix undefined canReadMoney in vendor overview
	- Files: Declared canReadMoney from the vendors:read permission used by the Vendor Ledger; verified no other undeclared variables in the overview.
	- Decisions: Money visibility continues to use the existing vendors:read permission; calculations are unchanged.
	- Validation: Backend vendor tests pass (10 suites, 92 tests); frontend vendor tests pass (14 tests); frontend production build passes.

- [x] Native-text ESC/POS receipt and faster Bluetooth
	- Files: `frontend/src/services/receipt-escpos.cjs`, `frontend/src/services/receipt-logo.js`, `frontend/src/services/webBluetoothPrint.js`, POS invoice/print/settings UI, receipt logo asset/path, and focused printer/Bluetooth/print tests.
	- Decisions: 80 mm is the default with 576 dots and 58 mm is retained and centred with a 384-dot printable area. Normal ASCII receipts use native ESC/POS text, bold/double-size commands and native Code128; Bengali and raster-only fallback use 24-dot minimum pure-black bands; the logo is thresholded at 320 dots and cached in memory/IndexedDB. Web Bluetooth builds the complete job, prefers writeWithoutResponse, starts at 180 bytes or MTU minus 3, uses 0-10 ms flow delay, adapts 100 then 20 bytes and reconnects/resumes.
	- Validation: Frontend tests pass (95/95); backend Jest passes (54 suites, 437 tests); frontend production build passes; isolated frontend-only `npm ci` and `npm run build` pass. No migration was run.

- [x] Label horizontal offset and digit size
	- Files: `frontend/src/app/inventory/barcodes/page.jsx`, `frontend/src/app/inventory/barcode-print.css`, `frontend/src/components/inventory/barcode-graphic.jsx`, and `frontend/tests/barcode-print.test.mjs`.
	- Decisions: Browser label content remains centred and uses `--label-offset-x` with a 2 mm default; the Barcode & Labels page persists the optional horizontal offset in localStorage; printed barcode digits are at least 6 pt. TSPL bytes and printer output remain unchanged, and each label copy retains exactly one print page.
	- Validation: Focused barcode browser-print tests pass (4/4); frontend production build passes.

- [x] one print button over usb and bluetooth
	- Files: `frontend/src/components/common/bluetooth-print-button.jsx`, Barcode & Labels page, receipt invoice modal, and focused print/Bluetooth tests.
	- Decisions: One primary Print button routes to a connected Bluetooth printer or the existing USB browser print dialog; exports and legacy TSPL/ESC/POS actions remain inside collapsed Printer settings. Bluetooth labels reuse the existing USB TSPL bytes, while receipts reuse the existing 58/80 mm ESC/POS builder.
	- Validation: The three targeted label/printer/receipt test files pass (19 tests); the frontend production build passes once. No migration was run.

- [x] barcode code128 for scanning
	- Files: `frontend/src/services/barcodeEngine.js`, `frontend/src/components/inventory/barcode-graphic.jsx`, `frontend/src/app/inventory/barcodes/page.jsx`, `frontend/src/app/inventory/barcode-print.css`, `frontend/src/app/globals.css`, and focused barcode/printer tests.
	- Decisions: 38x25 and 32x18 label barcodes use Code128 for browser, TSPL, and ESC/POS output; browser SVG modules are 0.25 mm (2 dots at 203 dpi), merge into exact integer-width bar runs, include 8 modules (2 mm) of quiet zone per side, and keep 6 pt human-readable digits. Numeric codes use Code128 C encoding; 38x25 bars are 10 mm high and 32x18 bars are 7 mm high. Product names remain clamped to two lines and the persisted horizontal offset is unchanged.
	- Validation: Frontend tests pass (98/98); frontend production build passes.

- [x] BLE TSPL bitmap printing
	- Files: `frontend/src/services/webBluetoothPrint.js`, `frontend/src/components/common/bluetooth-print-button.jsx`, `frontend/src/app/inventory/barcodes/page.jsx`, `frontend/src/components/pos/invoice-modal.jsx`, `frontend/src/app/inventory/barcode-print.css`, and focused BLE/printer tests.
	- Decisions: Mobile label and receipt printing renders the existing print DOM to an exact 1-bit canvas and sends only TSPL `BITMAP` data to XP-T361U printers; no TSPL text/barcode commands or BLE ESC/POS bytes are used. Labels use 304x200 dots for 38x25 and 256x144 dots for 32x18, with 2 mm gap and `PRINT 1,copies`; receipts use 384 or 576 dots and content-derived height, with zero gap and `PRINT 1,1`. The horizontal offset remains a DOM transform, and 38x25/32x18 name bars reserve separate fixed areas so names, barcodes, numbers and prices do not overlap. BLE keeps the saved printer characteristic, writes with response in 100-byte chunks, stops on the first write error, and performs no automatic resend or reconnect during a write.
	- Validation: Frontend bitmap, 100-byte transport and full test suite pass (101/101); production frontend build passes. USB and browser print methods remain unchanged.

- [x] Fix centred barcode label TSPL test expectations
	- Files: `backend/tests/barcode-engine.test.js`.
	- Decisions: The centred TSPL layout is intentional. Updated stale left-aligned coordinates and verified the strike line remains aligned with the centred original price.
	- Validation: Full backend Jest suite passes (54 suites, 437 tests); frontend production build passes.

- [x] Visible Bluetooth connect button on receipt and label screens
	- Files: `frontend/src/components/common/bluetooth-print-button.jsx` and focused frontend Bluetooth tests.
	- Decisions: Shared print controls show Connect Bluetooth above Print whenever disconnected; the tap calls `navigator.bluetooth.requestDevice` before any await, successful connections display the printer name and enable Print, and connection/print failures remain visible on screen.
	- Validation: Focused Web Bluetooth tests pass (14/14); all backend Jest tests pass (54 suites, 437 tests); frontend production build passes.

- [x] Fix mobile print canvas taint
	- Files: `frontend/src/services/webBluetoothPrint.js`, `frontend/src/services/receipt-logo.js`, receipt/label print views, CSS, and focused frontend tests.
	- Decisions: Mobile DOM bitmap rendering uses a `data:image/svg+xml` foreignObject URL instead of a blob URL; clone images and CSS image URLs are fetched and converted to data URLs before canvas rendering; the own-frontend receipt logo is fetched as a data URL and cache; receipt logo and print asset failures identify the failing asset/URL. External logo use is not required because `/brand/receipt-logo.png?v=2` is served locally.
	- Validation: Frontend tests pass (111/111); frontend production build passes; all backend Jest tests pass (54 suites, 437 tests).

- [x] BT-2 Remove foreignObject mobile print rendering
	- Files: `frontend/src/services/webBluetoothPrint.js`, `frontend/package.json`, `frontend/package-lock.json`, and `frontend/tests/web-bluetooth-print.test.mjs`.
	- Decisions: Mobile receipt and label DOM rendering uses html2canvas with `foreignObjectRendering: false`, `useCORS: true`, and `allowTaint: false`; the receipt logo remains same-origin and is prepared as a data URL; the TSPL bitmap builder and USB/Bluetooth sender behavior remain unchanged.
	- Validation: Frontend tests pass (111/111); frontend production build passes; all backend Jest tests pass (54 suites, 437 tests). No migration was run.

- [x] BT-3 ESC/POS receipts in receipt mode
	- Files: `frontend/src/services/webBluetoothPrint.js`, `frontend/src/components/pos/invoice-modal.jsx`, `frontend/src/app/inventory/barcodes/page.jsx`, and focused printer/Bluetooth tests.
	- Decisions: Bluetooth receipts render the existing DOM to a fixed 576-dot 1-bit canvas and send ESC/POS `ESC @` plus `GS v 0` bands of at most 128 rows, ending with `ESC d 4` and `GS V 66 0`; labels retain TSPL `SIZE/GAP/CLS/BITMAP/PRINT`. Receipt and label screens show their required printer-mode hints. Bluetooth writes prefer write-with-response, use 100-byte chunks with a 20 ms delay, stop on the first error, and do not resend.
	- Validation: Frontend tests pass (112/112); frontend production build passes; all backend Jest tests pass (54 suites, 437 tests). No migration was run.

- [x] BT-4 XP-T361U receipt transport and blank bitmap guard
	- Files: `frontend/src/services/webBluetoothPrint.js`, `frontend/src/components/common/bluetooth-print-button.jsx`, and focused Bluetooth tests.
	- Decisions: BLE receipt sends use write-without-response with `min(MTU - 3, 180)`-byte chunks and a 10 ms delay; a write exception switches the remaining data to 100-byte write-with-response chunks without reconnect or resend of already completed writes. Rendering counts set 1-bit pixels, blocks blank receipts with "Receipt rendered blank", and keeps an exact bitmap preview with total bytes and non-zero bitmap-byte count. Printer settings include a Test print that sends ESC initialization/text/feed, a fully black 576x40 GS v0 bar, and final feeds while reporting each sent part.
	- Validation: All backend Jest tests pass (54 suites, 437 tests); frontend production build passes; frontend Bluetooth and helper tests pass after the targeted test correction. No migration was run.

- [x] BT-5 Visible receipt canvas fix
	- Files: `frontend/src/services/webBluetoothPrint.js`, `frontend/src/components/pos/invoice-modal.jsx`, `frontend/src/components/common/bluetooth-print-button.jsx`, and `frontend/tests/web-bluetooth-print.test.mjs`.
	- Decisions: Bluetooth-only receipt capture finds the visible dialog receipt, waits for fonts/images/barcode assets, and falls back to a visible fixed 384/576 px body clone rather than the hidden print portal. html2canvas renders at the selected exact width with white background and no foreignObject; transparent pixels are white and dark alpha pixels use luminance below 160. Status shows element/canvas dimensions and black counts before/after threshold, plus a fully-white or zero-size debug line. USB/browser printing and printer speed behavior remain unchanged.
	- Validation: Frontend tests pass (115/115); frontend production build passes; all backend Jest tests pass (54 suites, 437 tests). No migration was run.

- [x] BT-6 Bluetooth receipt sharpness margins and speed
	- Files: `frontend/src/services/webBluetoothPrint.js`, `frontend/src/components/common/bluetooth-print-button.jsx`, `frontend/src/components/pos/invoice-modal.jsx`, and focused frontend printer tests.
	- Decisions: Bluetooth receipts use a hidden laid-out clone at the exact 384/576-dot content width, pure-black bold text, darkness thresholds, per-device margin/chunk/delay localStorage settings, a final 576/384-dot canvas, cropped bitmap rows with 16 blank rows retained, and ESC/POS 4-line feed/cut output. USB and label TSPL paths remain unchanged.
	- Validation: Frontend tests pass (118/118); all backend Jest suites pass (54 suites, 437 tests); frontend production build passes. No migration was run.

- [x] BT-7 Collapsed Bluetooth receipt clone fallback
	- Files: `frontend/src/services/webBluetoothPrint.js`, `frontend/src/components/common/bluetooth-print-button.jsx`, and `frontend/tests/web-bluetooth-print.test.mjs`.
	- Decisions: The Bluetooth-only receipt clone is laid out in a fixed body wrapper at the 384/576-dot width, with its visible receipt class scope and CSS variables copied, auto height, visible overflow, font/image waits and dual animation frames. Height uses max(scrollHeight, offsetHeight, bounding rect), and captures at the exact measured height. Heights below 120 px or zero-black canvases fall back to scaling the visible receipt element to the selected content width and report "Used fallback render"; measured and output dimensions are included in the debug line. USB and label paths are unchanged.
	- Validation: Frontend tests pass (119/119); all backend Jest suites pass (54 suites, 437 tests); frontend production build passes. No migration was run.

- [x] BT-8 Compact faster Bluetooth receipts
	- Files: `frontend/src/services/webBluetoothPrint.js`, `frontend/src/components/common/bluetooth-print-button.jsx`, and focused frontend printer tests.
	- Decisions: Bluetooth receipts use compact 22 px bold monospace text, 96 px logos, 25% tighter cloned spacing and solid 2 px divider lines, with 16 cropped blank rows and the final canvas height in the debug line. Defaults are 240 bytes/0 ms/Darker and writeWithoutResponse; write exceptions stop with no resend and offer a one-tap 180/10 fallback retry on the next Print tap. Raster height at most 1600 rows is one GS v0 block, while taller receipts use 512-row bands. Printer settings include four-preset sequential speed tests with timing/bytes-per-second results and per-preset saved selection. USB and browser printing remain unchanged.
	- Validation: Frontend tests pass (122/122); all backend Jest suites pass (54 suites, 437 tests); frontend production build passes. No migration was run.

- [x] BT-9 Receipt invoice and separator fixes
	- Files: `frontend/src/components/pos/invoice-modal.jsx`, `frontend/src/components/pos/xprinter-print.css`, `frontend/src/services/webBluetoothPrint.js`, `frontend/src/services/receipt-escpos.cjs`, `frontend/src/services/bluetooth-raster-print.cjs`, and focused receipt tests.
	- Decisions: Keep `Invoice: <number>` on its own wrapped 20 px bold DOM line directly under the date, preserve it in the Bluetooth clone, and use solid block separators with 10 px margins. Remove Nagad/barcode overlap with 10 px barcode spacing. Every receipt text line uses pure black and 700 weight; the selected Darkness threshold remains the single threshold for the whole receipt canvas.
	- Validation: Frontend tests pass (125/125); frontend production build passes.

- [x] BT-10 Bluetooth receipt layout redesign
	- Files: `frontend/src/services/bluetooth-receipt-layout.cjs`, `frontend/src/services/webBluetoothPrint.js`, `frontend/src/components/pos/invoice-modal.jsx`, frontend font dependencies, and focused Bluetooth tests.
	- Decisions: Render the Bluetooth-only receipt clone with bundled Inter/Noto Sans Bengali fonts, separated item name and quantity/price rows, block separators, 576-dot layout spacing, and centered Code 128 barcode. Barcode printing defaults on and is stored per device; the existing Bluetooth fallback now retains the redesigned clone. USB and on-screen receipt rendering remain unchanged.
	- Validation: Frontend tests pass (127); backend tests pass (54 suites, 437 tests); frontend production build passes. Browser bounding-box checks confirmed invoice visibility, centered barcode (0 px gap difference), 16 px item row gap, and no separator/text overlaps.

- [x] BT-11 Bluetooth label bitmap, layout, and printer settings
	- Files: Bluetooth label raster/service, Bluetooth printer settings and button, inventory barcode page, and focused frontend tests.
	- Decisions: Render labels on a white 304x200 or 256x144 canvas, pack black as 1/white as 0 with zero row padding, and expose per-device polarity and even-dot X/Y offsets. Center all label text and 2-dot Code 128 bars with at least 20-dot equal side gaps; distribute vertical whitespace evenly and fit names within two bold lines. Show label size, canvas dimensions, black-pixel count, and bytes sent. Receipt and USB printing remain unchanged.
	- Validation: Frontend tests pass (131); frontend production build passes; backend tests pass (54 suites, 437 tests). A 304x200 label remains 7,669 bytes.

- [x] BT-12 XP-T361U label polarity and vertical fit
	- Files: `frontend/src/services/bluetooth-label-layout.cjs`, `frontend/src/services/bluetooth-label-raster.cjs`, and focused Bluetooth label tests.
	- Decisions: TSPL BITMAP uses white=1, black=0, and 1 padding bits with Invert off; Invert on swaps pixel polarity. Keep per-device inversion, X/Y offsets, centered content, preview, and debug line. Add 6-dot name/barcode and 4-dot bar/number gaps; retain the 44-dot 38x25 bars because the price block remains at least 10 dots above the bottom edge. Preserve the strikethrough original-price row. Receipts and USB printing remain unchanged.
	- Validation: Frontend tests pass (138/138); frontend production build passes; backend tests pass (54 suites, 437 tests).

- [x] BT-13 Lock XP-T361U label polarity
	- Files: Bluetooth label settings and raster encoder, Barcode & Labels UI, and focused Bluetooth label tests.
	- Decisions: Use TSPL BITMAP white=1, black=0, and 1 padding bits, with final packed bytes polarity-inverted once; ignore legacy saved inversion values and do not expose an inversion setting. Retain centered layout, offsets, preview/debug line, 44-dot bars, 6-dot name/barcode gap, 4-dot bars/number gap, minimum 10-dot bottom price clearance, and the original-price strikethrough. Receipt and USB printing remain unchanged.
	- Validation: Frontend tests pass (137/137); frontend production build passes; backend tests pass (54 suites, 437 tests). Exact encoder assertions cover 0xFF white rows, 0x00 black rows, and 1 padding bits.
- [x] BT-14 Bluetooth label preview and price row
	- Files: Bluetooth label preview rendering, label raster/layout services, and focused label tests.
	- Decisions: Render the packed TSPL bitmap into a separate preview buffer with white paper and black ink; leave transmitted bitmap bytes/polarity unchanged. Optional original prices use bold 18-dot text and a 2-dot strike, remain centered on the current-price row, and have at least 6 dots after the barcode number and 10 dots of bottom clearance. Barcode height, labels without original price, receipt printing, and USB printing are unchanged.
	- Validation: Frontend tests pass (138/138); frontend production build passes; backend tests pass (54 suites, 437 tests). Packed white/black pixel tests assert 0xFF/0x00.
- [x] BT-15 Sequential Bluetooth label jobs
	- Files: Bluetooth label raster jobs, Web Bluetooth transport, shared print button, Barcode & Labels printer settings, and focused Bluetooth tests.
	- Decisions: Send each expanded label/copy as its own TSPL job, wait the persisted 700 ms default (minimum 300 ms) between jobs, retry failed BLE chunks up to three times, and report per-label progress plus sent counts on failure. Label artwork, receipt, USB, and polarity behavior are unchanged.
	- Validation: Frontend tests pass (142/142); backend tests pass (54 suites, 437 tests); frontend production build passes. Mock-timer tests verify five independent jobs, awaited delays, 1/5–5/5 progress, transient retry, and partial failure counts.

- [x] BT-16 Replace site and receipt logos
	- Files: Main and receipt logo assets/paths, login/sidebar/challan images, root metadata icons, service-worker precache/version, and receipt asset test.
	- Decisions: Use the cache-busted `logo.jpeg` for site branding and browser icons, and the same-origin cache-busted `brand/receipt-logo.png` for USB and Bluetooth receipts. Keep receipt rendering/printing behavior unchanged and replace the old POS cache when the worker activates.
	- Validation: Frontend tests pass (142/142); all backend Jest tests pass (54 suites, 437 tests); frontend production build passes. No migration was run.
- [x] BT-17 Dedicated browser favicon
	- Files: Emblem-only favicon generator and PNG/ICO assets, root metadata icons, service-worker cache version, and favicon asset test.
	- Decisions: Crop only the first connected logo artwork region and fit it inside a transparent square with 5% margins; keep main and receipt logo usage unchanged. No PWA manifest exists.
	- Validation: Frontend asset tests, full backend Jest suite, and frontend production build pass; generated image bounds and file sizes inspected.
- [x] BT-18 Transparent website logo backgrounds
	- Files: Login/sidebar branding, transfer-challan logo URL, app icon cache versions, receipt logo URL, and focused favicon/receipt raster tests.
	- Decisions: The main and receipt PNGs already have transparent backgrounds; use the existing transparent emblem icon with readable HTML PureBazar text on dark login/sidebar areas, and retain the full transparent logo on the white challan. Receipt rasterization composites transparent pixels onto white; receipt and label layouts/polarity are unchanged.
	- Validation: Frontend tests pass (145/145); all backend Jest tests pass (54 suites, 437 tests); frontend production build passes. No image files were created and no migration was run.
