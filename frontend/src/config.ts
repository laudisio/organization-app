export const appConfig = {
  apiUrl: (import.meta.env.VITE_API_URL || 'http://localhost:4000').replace(/\/+$/, ''),
  awsRegion: import.meta.env.VITE_AWS_REGION || 'us-east-1',
  cognitoUserPoolId: import.meta.env.VITE_COGNITO_USER_POOL_ID || '',
  cognitoClientId: import.meta.env.VITE_COGNITO_CLIENT_ID || '',
  localDevMode: import.meta.env.VITE_LOCAL_DEV_MODE === 'true',
  localDevEmail: import.meta.env.VITE_LOCAL_DEV_EMAIL || 'rafalau2202@gmail.com',
};

export const isCognitoConfigured = Boolean(
  appConfig.cognitoUserPoolId && appConfig.cognitoClientId,
);
