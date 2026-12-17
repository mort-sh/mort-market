# Shortcuts for the catalog gate and release in CONTRIBUTING.md. There is no build: the catalog is JSON manifests,
# skills and pinned submodules.
.DEFAULT_GOAL := help
.PHONY: help setup build test all deploy

help: ## List the targets
	@awk 'BEGIN {FS = ":.*## "} /^[a-z]+:.*## / {printf "  make %-7s %s\n", $$1, $$2}' $(MAKEFILE_LIST)

setup: ## Fetch the extension submodules and enable the identity-scrub hooks
	git submodule update --init
	./plugins/identity-scrub/githooks/install.sh

build: ## No build step: check that the catalog pins match the submodules and the root stays clean
	scripts/check-pins.sh

test: ## Run the tests of the sync, release and integration scripts
	bun test scripts

all: build test ## Run the catalog gate CI runs: also validates the Claude plugins and checks the README pictures
	@for dir in plugins/*/; do \
		dir=$${dir%/}; \
		[ -f "$$dir/.claude-plugin/plugin.json" ] || continue; \
		[ "$$(git ls-files -s -- "$$dir" | awk 'NR == 1 {print $$1}')" = 160000 ] && continue; \
		echo "claude plugin validate ./$$dir --strict"; \
		claude plugin validate "./$$dir" --strict || exit 1; \
	done
	bun scripts/screenshots.ts --check

deploy: ## Publish catalog release VERSION=vX.Y.Z from a clean main that CI passed (scripts/release.sh)
	$(if $(VERSION),,$(error deploy needs VERSION=vX.Y.Z, newer than every catalog tag))
	bash scripts/release.sh $(VERSION) --publish
