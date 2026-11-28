.PHONY: build lint test test-banner e2e validate check prod-build dashboard
build:        ; python3 tools/build_workflows.py
lint:         ; node tools/lint_workflows.js workflows && shellcheck -s sh scripts/*.sh tests/*.sh
test:         ; node --test tests/*.test.js
test-banner:  ; sh tests/banner.test.sh
e2e:          ; node tests/e2e/run_e2e.js
validate:     ; npm run validate
# Демо-данные KPI-дашборда (docs/dashboard) через production-код SVF 22
dashboard:    ; node tools/demo_kpi.js
check: build lint test test-banner dashboard
# Сборка для продакшена с уникальной солью (webhook-пути и секрет Telegram) — в build/, не в git
prod-build:   ; python3 tools/build_workflows.py --salt "$$(openssl rand -hex 16)" --out build/workflows
