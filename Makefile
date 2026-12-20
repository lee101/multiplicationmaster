VENV?=.venv

.PHONY: venv install test deploy

venv:
	python3 -m venv $(VENV)

install: venv
	$(VENV)/bin/pip install -r requirements_new.txt pytest httpx

test:
	$(VENV)/bin/python -m pytest -q tests

deploy:
	bash deploy.sh
