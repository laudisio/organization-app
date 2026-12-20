#!/usr/bin/env bash
set -euo pipefail

# Cria a conta exclusiva no Amazon Cognito (sem cadastro público).
# Uso:
#   ./scripts/create-admin-user.sh <USER_POOL_ID> <EMAIL> [AWS_REGION]
#
# Exemplo:
#   ./scripts/create-admin-user.sh us-east-1_AbCdEfGhI rafalau2202@gmail.com us-east-1

if [ $# -lt 2 ]; then
  echo "Uso: $0 <USER_POOL_ID> <EMAIL> [AWS_REGION]"
  exit 1
fi

USER_POOL_ID="$1"
EMAIL="$2"
REGION="${3:-us-east-1}"

echo "Criando usuário exclusivo ($EMAIL) no User Pool $USER_POOL_ID ($REGION)..."

aws cognito-idp admin-create-user \
  --region "$REGION" \
  --user-pool-id "$USER_POOL_ID" \
  --username "$EMAIL" \
  --user-attributes Name=email,Value="$EMAIL" Name=email_verified,Value=true \
  --desired-delivery-mediums EMAIL

echo ""
echo "Usuário criado com sucesso!"
echo "Uma senha temporária foi enviada para $EMAIL."
echo "No primeiro login no aplicativo, você será orientado a definir sua senha definitiva."
