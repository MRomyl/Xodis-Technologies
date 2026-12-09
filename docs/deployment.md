# Proxmox deployment

Provision a dedicated Ubuntu Server VM. A starting allocation for the Xeon host is 4 vCPUs, 8 GiB RAM and 80 GiB disk. Size storage and backups against actual catalog history and retention needs. Keep VM SSH and Proxmox management on a private LAN or VPN.

## Containers and Cloudflare

1. Install Docker Engine and Compose v2 in the VM. Clone Xodis into a persistent project directory. Set the variables described in [the README](../README.md). Use a public URL such as `https://pc.example.com`, test Stripe secrets and an SMTP account approved for the demo.
2. Run `docker compose up -d --build`. Nginx listens on VM loopback port 8080. PostgreSQL is reachable only through the internal Compose network. Check `curl -f http://127.0.0.1:8080/api/health` and inspect `docker compose logs`.
3. On the Ubuntu VM, install the Cloudflare-managed tunnel connector and configure a public application route for the requested hostname to `http://127.0.0.1:8080`. Cloudflare terminates public HTTPS. Nginx reaches Express over the private container network. Configure HTTPS redirection at Cloudflare and keep the tunnel token in a root-accessible secret store. [Cloudflare Tunnel setup](https://developers.cloudflare.com/tunnel/get-started/)
4. Verify the HTTPS hostname, secure session cookie and webhook endpoint. Use sandbox Stripe transactions for verification.

## Backups and restore

Run `deploy/backup.sh` from the deployed checkout. It creates an atomic PostgreSQL custom-format dump and restricts its permissions. Install a daily timer or use the deployment account's crontab, for example:

```cron
17 3 * * * XODIS_BACKUP_DIR=/srv/xodis-backups /srv/xodis/deploy/backup.sh >> /srv/xodis-backups/backup.log 2>&1
```

Create the backup directory with restricted permissions first. If the Compose environment is outside the checkout, set `COMPOSE_ENV_FILES` to the same file used for deployment and `COMPOSE_PROJECT_NAME=xodis`. Configure off-host copy, encryption, retention and failure alerts for the chosen storage. Periodically verify a dump by restoring it to a **separate scratch database** and checking representative catalog, build and order records.

```sh
docker compose exec -T db createdb -U xodis xodis_restore_check
docker compose exec -T db pg_restore -U xodis -d xodis_restore_check --exit-on-error < backups/xodis-REPLACE.dump
docker compose exec -T db psql -U xodis -d xodis_restore_check -c 'SELECT count(*) FROM components'
```

## GitHub Actions

The CI workflow installs dependencies, builds React, runs tests with PostgreSQL, validates Compose configuration and builds the container image. The deploy workflow is manually dispatched from `main` and targets a self-hosted Linux runner labeled `xodis`. Keep that runner dedicated to trusted deployment jobs. Restrict the production environment to `main` and assign required reviewers. Add a production environment variable `XODIS_ENV_FILE` pointing to a readable secret environment file on the runner. The deployed Compose project is named `xodis`. Docker group membership grants extensive privileges, so keep the runner account and repository access tightly controlled.

Take a backup before a schema-changing deploy. Restore the prior source revision only after checking its compatibility with applied migrations. Rehearse restores against a scratch database before serving customers.
