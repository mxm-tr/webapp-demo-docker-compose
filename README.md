# Tasty Crousty 67

A pickup-ordering web app with a Node.js API and PostgreSQL storage.

## Run with Docker

Create your local environment file and change the sample password before using the production stack:

```sh
cp .env.example .env
```

Then start the production stack:

```sh
docker compose up -d
```

## Rebuild a new version

Set a new `APP_IMAGE_TAG` in `.env`, then build, publish, and redeploy:

```sh
docker compose build
docker compose push
docker compose up -d
```

## Run a dev environment

Create a separate development environment file:

```sh
cp .env.dev.example .env.dev
```

Start the app at [http://localhost:3001](http://localhost:3001):

```sh
docker compose --env-file .env.dev -f compose-dev.yaml up --build
```

## Deploy using ansible

* Create your local environment file and change the sample password before using the production stack:

```sh
cp .env.example .env
```

* Edit the `ansible/inventory.yml` with your own domain
* Deploy using
```bash
ansible-playbook -i ansible/inventory.yml ansible/main.yml -e "docker_username=mxmtr86"  -e "docker_token=dckr_pat_xxx" # (use `-t app` to only deploy the app)
```

## Deploy to Kubernetes with GitHub Actions

Pushing any branch builds and pushes `docker.io/mxmtr86/docker-course` tagged with the commit SHA, then deploys that branch as a separate Helm release to the `tasty-crousty` namespace. Its URL is `<branch>-<short-hash>.tastycrousty67.mxmtr.ovh`; the `main` release also accepts `tastycrousty67.mxmtr.ovh` over HTTPS when Cert-Manager is configured. The `*.tastycrousty67.mxmtr.ovh` wildcard DNS record should point to the Traefik ingress. The workflow adds the deployed URL to its run summary and creates or updates a preview-link comment on open pull requests for that branch.

Add these repository or environment secrets in GitHub:

- `DOCKERHUB_TOKEN`: Docker Hub access token authorized to push the image.
- `DOCKERHUB_PULL_SECRET`: Docker Hub access token authorized to pull the private image. The workflow creates the `dockerhub-pull` Kubernetes secret from it.
- `KITCHEN_USERNAME` and `KITCHEN_PASSWORD`: HTTP Basic credentials for the kitchen display. The workflow creates or updates the `kitchen-auth` Kubernetes Secret from these values.
- `KUBE_TOKEN`, `KUBE_SERVER`, and `KUBE_CA_CERT`: ServiceAccount token, API server URL, and PEM-encoded cluster CA certificate. See [DEPLOY.md](DEPLOY.md) for how to create the namespace-scoped deployment identity and obtain these values.

Set these GitHub environment variables in `kubeadm-staging`:

- `DOMAIN_SUFFIX`: `tastycrousty67.mxmtr.ovh` (without `*.` or a leading dot).
- `CERT_MANAGER_ISSUER`: `letsencrypt-staging` while testing, then `letsencrypt-prod` after validation.

Connect to a branch's PostgreSQL database (replace `<release>` with that branch's Helm release name):

```sh
kubectl exec -it -n tasty-crousty <release>-postgresql-0 -- \
  sh -c 'PGPASSWORD="$(cat /opt/bitnami/postgresql/secrets/postgres-password)" psql -U postgres -d tasty_crousty'
```

## API

- `GET /api/health` checks the database connection.
- `GET /api/menu` returns menu items and categories.
- `POST /api/orders` stores a pickup order. Send `customerName`, optional `note`, and `items` as `{ "id": "classic-crousty", "quantity": 1 }` entries. Prices are calculated by the server.
- `GET /api/orders` returns the latest 100 pickup orders for the kitchen display and requires HTTP Basic authentication.

## Kitchen display

Set `KITCHEN_USERNAME` and `KITCHEN_PASSWORD` in `.env` (or `.env.dev`) before starting the Compose app, then open `/kitchen`. The kitchen page refreshes its latest-100 order queue automatically every 30 seconds and also has a manual refresh button. Keep this page behind HTTPS; Basic authentication credentials are not safe to send over plaintext HTTP.

The kitchen API fails closed with `503` until both credentials are configured. For Kubernetes, create a `kitchen-auth` Secret in the `tasty-crousty` namespace with `username` and `password` keys. The chart reads these keys into the app environment when present; do not put the password directly in `values.yaml`. If you create the Secret after the app pods have started, redeploy or restart the app pods so they load it.

The Helm chart enables NetworkPolicies that allow Traefik ingress to the app, app egress to PostgreSQL and cluster DNS, and PostgreSQL ingress from the app only. This requires a NetworkPolicy-capable CNI; the current cluster uses Calico.