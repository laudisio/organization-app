export interface BackendConfig {
  tableName: string;
  allowedEmail: string;
  sesFromEmail: string;
  appBaseUrl: string;
  awsRegion: string;
  localDevMode: boolean;
}

export function loadConfig(): BackendConfig {
  return {
    tableName: process.env.TABLE_NAME || 'OrganizationAppData',
    allowedEmail: (process.env.ALLOWED_EMAIL || 'rafalau2202@gmail.com').trim().toLowerCase(),
    sesFromEmail: (process.env.SES_FROM_EMAIL || process.env.ALLOWED_EMAIL || 'rafalau2202@gmail.com').trim(),
    appBaseUrl: (process.env.APP_BASE_URL || 'http://localhost:5173').replace(/\/+$/, ''),
    awsRegion: process.env.AWS_REGION || 'us-east-1',
    localDevMode: process.env.LOCAL_DEV_MODE === 'true',
  };
}
