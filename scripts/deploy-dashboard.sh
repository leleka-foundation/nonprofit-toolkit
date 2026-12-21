#!/usr/bin/env bash
# Deploy the donations dashboard to GCP Cloud Run
#
# Usage: ./scripts/deploy-dashboard.sh [--dry-run] [--skip-build]
#
# This script:
# 1. Ensures the session-signing secret in Secret Manager
# 2. Builds the Docker image via Cloud Build
# 3. Deploys the Cloud Run Service
#
# Sign-in reuses the MCP server's Google OAuth client (GOOGLE_CLIENT_ID and
# the MCP_GOOGLE_CLIENT_SECRET secret). The dashboard's callback URL has to be
# added to that client once; the script prints it at the end.
#
# Prerequisites:
# - gcloud CLI authenticated
# - .env with PROJECT_ID, REGION, GOOGLE_CLIENT_ID, MCP_ALLOWED_DOMAIN
# - scripts/deploy-mcp.sh run once, so MCP_GOOGLE_CLIENT_SECRET exists

set -euo pipefail

GREEN='\033[0;32m'
YELLOW='\033[1;33m'
RED='\033[0;31m'
NC='\033[0m'

log()   { echo -e "${GREEN}[dashboard]${NC} $1"; }
warn()  { echo -e "${YELLOW}[dashboard]${NC} $1"; }
error() { echo -e "${RED}[dashboard]${NC} $1" >&2; }

if [[ -z "${__DASHBOARD_DEPLOY_LOADED:-}" ]]; then
  if [[ ! -f .env ]]; then
    error ".env file not found. Copy from .env.example and configure."
    exit 1
  fi
  export __DASHBOARD_DEPLOY_LOADED=1
  exec dotenvx run --overload -- bash "$0" "$@"
fi

DRY_RUN=false
SKIP_BUILD=false
while [[ $# -gt 0 ]]; do
  case $1 in
    --dry-run)    DRY_RUN=true;    shift ;;
    --skip-build) SKIP_BUILD=true; shift ;;
    *)            error "Unknown option: $1"; exit 1 ;;
  esac
done

PROJECT_ID="${PROJECT_ID:?PROJECT_ID must be set}"
REGION="${REGION:-us-central1}"
AR_REPO="${AR_REPO:-donations}"
DATASET_RAW="${DATASET_RAW:-donations_raw}"
DATASET_CANON="${DATASET_CANON:-donations}"
TIME_ZONE="${TIME_ZONE:-America/Los_Angeles}"
RUNTIME_SA="${RUNTIME_SA:-donations-etl-sa}"
RUNTIME_SA_EMAIL="${RUNTIME_SA}@${PROJECT_ID}.iam.gserviceaccount.com"
GOOGLE_CLIENT_ID="${GOOGLE_CLIENT_ID:?GOOGLE_CLIENT_ID must be set}"
ALLOWED_DOMAIN="${DASHBOARD_ALLOWED_DOMAIN:-${MCP_ALLOWED_DOMAIN:?MCP_ALLOWED_DOMAIN or DASHBOARD_ALLOWED_DOMAIN must be set}}"

SERVICE_NAME="${DASHBOARD_SERVICE_NAME:-donations-dashboard}"
IMAGE_URI="${REGION}-docker.pkg.dev/${PROJECT_ID}/${AR_REPO}/${SERVICE_NAME}:latest"

log "Project: ${PROJECT_ID}  Region: ${REGION}  Service: ${SERVICE_NAME}  Domain: @${ALLOWED_DOMAIN}"

if [[ "$DRY_RUN" == "true" ]]; then
  warn "DRY RUN — no changes will be made"
fi

if ! gcloud auth print-access-token >/dev/null 2>&1; then
  error "Not authenticated with gcloud. Run: gcloud auth login"
  exit 1
fi

# ── Session secret ────────────────────────────────────────────────
# Signs sign-in cookies. Created once with a random value; never replaced,
# so redeploying keeps everyone signed in.

log "Ensuring DASHBOARD_SESSION_SECRET..."
if [[ "$DRY_RUN" != "true" ]]; then
  if ! gcloud secrets describe DASHBOARD_SESSION_SECRET --project "${PROJECT_ID}" >/dev/null 2>&1; then
    __SECRET_VALUE="$(openssl rand -base64 48)" bun scripts/ensure-secret.ts \
      --project "${PROJECT_ID}" --name DASHBOARD_SESSION_SECRET --from-env __SECRET_VALUE
  fi
  for SECRET_NAME in DASHBOARD_SESSION_SECRET MCP_GOOGLE_CLIENT_SECRET ORG_NAME; do
    gcloud secrets add-iam-policy-binding "${SECRET_NAME}" \
      --member="serviceAccount:${RUNTIME_SA_EMAIL}" \
      --role="roles/secretmanager.secretAccessor" \
      --project="${PROJECT_ID}" --quiet >/dev/null 2>&1
  done
fi

# ── Build ─────────────────────────────────────────────────────────

if [[ "$SKIP_BUILD" == "true" ]]; then
  warn "Skipping build (--skip-build)"
elif [[ "$DRY_RUN" == "true" ]]; then
  log "Would build ${IMAGE_URI} from apps/dashboard/Dockerfile"
else
  log "Building image via Cloud Build..."
  gcloud builds submit \
    --project "${PROJECT_ID}" \
    --config apps/dashboard/cloudbuild.yaml \
    --substitutions "_IMAGE_URI=${IMAGE_URI}" \
    --quiet \
    .
fi

# ── Deploy ────────────────────────────────────────────────────────

if [[ "$DRY_RUN" == "true" ]]; then
  log "Would deploy ${SERVICE_NAME} to Cloud Run"
  exit 0
fi

EXISTING_URL=$(gcloud run services describe "${SERVICE_NAME}" \
  --region "${REGION}" --project "${PROJECT_ID}" \
  --format='value(status.url)' 2>/dev/null || echo '')
BASE_URL_VALUE="${DASHBOARD_URL:-${EXISTING_URL:-https://placeholder.example.com}}"

# Anyone can reach the URL; the app itself only lets in signed-in accounts
# from ALLOWED_DOMAIN. Slack never sees the data: its link previews come
# from the Slack bot.
gcloud run deploy "${SERVICE_NAME}" \
  --region "${REGION}" \
  --project "${PROJECT_ID}" \
  --image "${IMAGE_URI}" \
  --service-account "${RUNTIME_SA_EMAIL}" \
  --set-env-vars "\
PROJECT_ID=${PROJECT_ID},\
DATASET_RAW=${DATASET_RAW},\
DATASET_CANON=${DATASET_CANON},\
TIME_ZONE=${TIME_ZONE},\
GOOGLE_CLIENT_ID=${GOOGLE_CLIENT_ID},\
ALLOWED_DOMAIN=${ALLOWED_DOMAIN},\
BASE_URL=${BASE_URL_VALUE}" \
  --set-secrets "\
GOOGLE_CLIENT_SECRET=MCP_GOOGLE_CLIENT_SECRET:latest,\
SESSION_SECRET=DASHBOARD_SESSION_SECRET:latest,\
ORG_NAME=ORG_NAME:latest" \
  --memory 1Gi \
  --cpu 1 \
  --min-instances 0 \
  --max-instances 3 \
  --port 8080 \
  --allow-unauthenticated \
  --quiet

SERVICE_URL=$(gcloud run services describe "${SERVICE_NAME}" \
  --region "${REGION}" --project "${PROJECT_ID}" \
  --format='value(status.url)')

if [[ -z "${DASHBOARD_URL:-}" && "${BASE_URL_VALUE}" != "${SERVICE_URL}" ]]; then
  log "Setting BASE_URL to ${SERVICE_URL}..."
  gcloud run services update "${SERVICE_NAME}" \
    --region "${REGION}" --project "${PROJECT_ID}" \
    --update-env-vars "BASE_URL=${SERVICE_URL}" --quiet
  BASE_URL_VALUE="${SERVICE_URL}"
fi

echo ""
log "Deployed: ${BASE_URL_VALUE}"
echo ""
log "One-time steps if not done yet:"
log "  1. Google Cloud console > APIs & Services > Credentials > the OAuth client"
log "     ${GOOGLE_CLIENT_ID}: add this Authorized redirect URI:"
log "       ${BASE_URL_VALUE}/auth/callback"
log "  2. For Slack link previews: set DASHBOARD_URL=${BASE_URL_VALUE} in .env,"
log "     redeploy the Slack bot, and in the Slack app settings add the"
log "     links:read and links:write scopes, subscribe to the link_shared event"
log "     and add the dashboard's domain under App unfurl domains."
