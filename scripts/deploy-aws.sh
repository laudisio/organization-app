#!/usr/bin/env bash
set -euo pipefail

# ==============================================================================
# Script único de implantação na AWS (para rodar no AWS CloudShell)
# Faz automaticamente:
#   1. Solicita verificação do e-mail no Amazon SES
#   2. Faz build e deploy do backend completo (Cognito, DynamoDB, API, Lambdas, EventBridge)
#   3. Cria sua conta exclusiva no Cognito (se ainda não existir)
#   4. Se já existir um app do Amplify chamado "organization-app" (ou se passar AMPLIFY_APP_ID),
#      configura automaticamente as variáveis VITE_*, regra SPA, CORS/AppBaseUrl e dispara o build!
# ==============================================================================

REGION="${AWS_REGION:-us-east-1}"
STACK_NAME="${STACK_NAME:-organization-app}"
EMAIL="${ALLOWED_EMAIL:-rafalau2202@gmail.com}"
AMPLIFY_APP_ID="${AMPLIFY_APP_ID:-}"

echo "============================================================"
echo " Implantação automática: Organização Pessoal ($REGION)"
echo " E-mail exclusivo: $EMAIL"
echo "============================================================"

# 1. Garantir esbuild no PATH
export PATH="$PWD/node_modules/.bin:$PATH"

# 2. Verificar identidade no Amazon SES
echo ""
echo "[1/5] Solicitando verificação do e-mail $EMAIL no Amazon SES..."
aws ses verify-email-identity --email-address "$EMAIL" --region "$REGION"
echo "  -> OK! (Se ainda não clicou no link da AWS no seu Gmail, clique lá para liberar envios.)"

# 3. Instalar dependências, compilar shared e empacotar Lambdas
echo ""
echo "[2/5] Instalando dependências, compilando shared e empacotando Lambdas..."
npm ci
if [ -f node_modules/esbuild/install.js ]; then
  node node_modules/esbuild/install.js >/dev/null 2>&1 || true
fi
npm run build --workspace=shared
npm run bundle:lambda --workspace=backend

# 4. Descobrir App do Amplify (se já foi conectado ao GitHub)
APP_BASE_URL="http://localhost:5173"
if [ -z "$AMPLIFY_APP_ID" ]; then
  AMPLIFY_APP_ID=$(aws amplify list-apps --region "$REGION" \
    --query "apps[?contains(repository, 'organization-app') || name=='organization-app'].appId | [0]" \
    --output text 2>/dev/null || true)
  if [ "$AMPLIFY_APP_ID" = "None" ]; then
    AMPLIFY_APP_ID=""
  fi
fi

if [ -n "$AMPLIFY_APP_ID" ]; then
  AMPLIFY_DOMAIN=$(aws amplify get-app --app-id "$AMPLIFY_APP_ID" --region "$REGION" \
    --query "app.defaultDomain" --output text)
  APP_BASE_URL="https://main.${AMPLIFY_DOMAIN}"
  echo "  -> App Amplify encontrado ($AMPLIFY_APP_ID): $APP_BASE_URL"
fi

# 5. Build e Deploy com AWS SAM (sem perguntas interativas)
echo ""
echo "[3/5] Fazendo build e deploy da infraestrutura AWS SAM..."
pushd infra >/dev/null
sam build
sam deploy \
  --stack-name "$STACK_NAME" \
  --region "$REGION" \
  --resolve-s3 \
  --capabilities CAPABILITY_IAM \
  --no-confirm-changeset \
  --no-fail-on-empty-changeset \
  --parameter-overrides \
    "AllowedEmail=$EMAIL" \
    "SesFromEmail=$EMAIL" \
    "AppBaseUrl=$APP_BASE_URL"
popd >/dev/null

# Ler outputs do CloudFormation
get_output() {
  aws cloudformation describe-stacks \
    --stack-name "$STACK_NAME" \
    --region "$REGION" \
    --query "Stacks[0].Outputs[?OutputKey=='$1'].OutputValue | [0]" \
    --output text
}

API_URL=$(get_output "ApiUrl")
USER_POOL_ID=$(get_output "CognitoUserPoolId")
CLIENT_ID=$(get_output "CognitoUserPoolClientId")

# 6. Criar usuário exclusivo no Cognito (idempotente)
echo ""
echo "[4/5] Garantindo criação da conta exclusiva ($EMAIL) no Amazon Cognito..."
if aws cognito-idp admin-get-user --user-pool-id "$USER_POOL_ID" --username "$EMAIL" --region "$REGION" >/dev/null 2>&1; then
  echo "  -> Usuário $EMAIL já existe no Cognito."
else
  aws cognito-idp admin-create-user \
    --region "$REGION" \
    --user-pool-id "$USER_POOL_ID" \
    --username "$EMAIL" \
    --user-attributes Name=email,Value="$EMAIL" Name=email_verified,Value=true \
    --desired-delivery-mediums EMAIL >/dev/null
  echo "  -> Usuário criado! Verifique seu Gmail para pegar a senha temporária."
fi

# 7. Configurar Amplify automaticamente (se o app já existir)
echo ""
echo "[5/5] Configurando AWS Amplify..."
if [ -n "$AMPLIFY_APP_ID" ]; then
  aws amplify update-app \
    --app-id "$AMPLIFY_APP_ID" \
    --region "$REGION" \
    --environment-variables \
      "VITE_API_URL=$API_URL,VITE_AWS_REGION=$REGION,VITE_COGNITO_USER_POOL_ID=$USER_POOL_ID,VITE_COGNITO_CLIENT_ID=$CLIENT_ID" \
    --custom-rules \
      '[{"source":"</^[^.]+$|\\.(?!(css|gif|ico|jpg|js|png|txt|svg|woff|woff2|ttf|map|json)$)([^.]+$)/>","target":"/index.html","status":"200"}]' \
    >/dev/null

  aws amplify start-job \
    --app-id "$AMPLIFY_APP_ID" \
    --branch-name main \
    --job-type RELEASE \
    --region "$REGION" >/dev/null

  echo ""
  echo "============================================================"
  echo " TUDO PRONTO E PUBLICADO!"
  echo " URL do seu aplicativo: $APP_BASE_URL"
  echo "============================================================"
  echo " O build do Amplify foi iniciado automaticamente (leva ~2 min)."
  echo " Lembre-se de:"
  echo "  1. Clicar no link de verificação do Amazon SES no seu Gmail."
  echo "  2. Usar a senha temporária recebida no Gmail no 1º login."
else
  echo ""
  echo "============================================================"
  echo " BACKEND IMPLANTADO COM SUCESSO!"
  echo "============================================================"
  echo " Falta apenas conectar o GitHub no AWS Amplify:"
  echo "  1. Abra AWS Amplify -> Create new app -> GitHub -> laudisio/organization-app (branch main)."
  echo "  2. Assim que o app for criado no Amplify, rode ESTE MESMO SCRIPT novamente"
  echo "     que ele configura automaticamente as 4 variáveis, regra SPA, CORS e dispara o deploy!"
  echo ""
  echo " (Se preferir colar manualmente no Amplify, aqui estão os valores):"
  echo "  VITE_API_URL=$API_URL"
  echo "  VITE_AWS_REGION=$REGION"
  echo "  VITE_COGNITO_USER_POOL_ID=$USER_POOL_ID"
  echo "  VITE_COGNITO_CLIENT_ID=$CLIENT_ID"
fi
