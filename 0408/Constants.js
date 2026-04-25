function getWorkbookRoles() {
  return {
    MASTER_DATA: 'MASTER_DATA',
    CONFIGS: 'CONFIGS',
    EMAIL_SETTINGS: 'EMAIL_SETTINGS',
    LOGS: 'LOGS'
  };
}

function getSheetNames() {
  return {
    REFERRERS: 'Referrers',
    PROSPECTS: 'Prospects',
    TOKEN_INDEX: 'Token Index',
    CONFIG: 'Config',
    LOOKUP_LISTS: 'Lookup Lists',
    DASHBOARD: 'Dashboard',
    LEGEND: 'Legend',
    TEMPLATES: 'Templates',
    MERGE_VARIABLES: 'Merge Variables',
    BRAND_SETTINGS: 'Brand Settings',
    SYSTEM_LOG: 'System Log',
    ERRORS: 'Errors',
    TRIGGER_AUDIT: 'Trigger Audit',
    CLIENT_REGISTRY: 'Client Registry',
    REGISTRY_AUDIT: 'Audit Log',
    JOB_STATUS: 'Job Status'   // ADD THIS
  };
}

function getRegistryLifecycleStatuses() {
  return ['Draft', 'Setup In Progress', 'Ready for Onboarding', 'Active', 'Paused', 'Disabled', 'Archived'];
}

function getFeatureFlags() {
  return ['rewards', 'webhook', 'portal', 'sms', 'followup'];
}

function getCustomerCategories() {
  return ['Standard Customers', 'Realtor Partners', 'Strategic Partners', 'Uncategorized'];
}

function getReferralLifecycleStatuses() {
  return ['Invited', 'Link Clicked', 'Lead Submitted', 'Qualified', 'Converted', 'Lost'];
}

function getProspectStatuses() {
  return ['Submitted', 'Throttled', 'Confirmed', 'Qualified', 'Won', 'Lost', 'Closed'];
}

function getRewardStatuses() {
  return ['None', 'Pending', 'Issued', 'Redeemed'];
}

function getDuplicateResults() {
  return ['Clean', 'Hard Duplicate', 'Soft Flag'];
}

function getScriptPropertyKeys() {
  return {
    MASTER_REGISTRY_ID: 'MASTER_REGISTRY_ID',
    ONBOARDING_ROOT_FOLDER_ID: 'ONBOARDING_ROOT_FOLDER_ID',
    SENDLY_APPS_SCRIPT_URL: 'SENDLY_APPS_SCRIPT_URL',
    ENVIRONMENT: 'ENVIRONMENT',
    APPROVED_LIBRARY_VERSION: 'APPROVED_LIBRARY_VERSION',
    CLIENT_ID: 'CLIENT_ID',
    CLIENT_NAME: 'CLIENT_NAME',
    PRIMARY_FOLDER_ID: 'PRIMARY_FOLDER_ID',
    MASTER_DATA_ID: 'MASTER_DATA_ID',
    CONFIGS_ID: 'CONFIGS_ID',
    EMAIL_SETTINGS_ID: 'EMAIL_SETTINGS_ID',
    LOGS_ID: 'LOGS_ID',
    GMAIL_OAUTH_CLIENT_ID:     'GMAIL_OAUTH_CLIENT_ID',
    GMAIL_OAUTH_CLIENT_SECRET: 'GMAIL_OAUTH_CLIENT_SECRET'
  };
}

function getConfigKeys() {
  return [
    'BASE_URL',
    'BATCH_SIZE',
    'TOKEN_LENGTH',
    'THROTTLE_HOURS',
    'QR_IMAGE_SIZE',
    'ENVIRONMENT',
    'FOLLOW_UP_ENABLED',
    'FOLLOW_UP_1_DAYS',
    'FOLLOW_UP_1_SUBJECT',
    'FOLLOW_UP_1_BODY',
    'FOLLOW_UP_2_DAYS',
    'FOLLOW_UP_2_SUBJECT',
    'FOLLOW_UP_2_BODY'
  ];
}

function getColumnMaps() {
  return {
    CLIENT_REGISTRY: {
      CLIENT_ID: 1,
      CLIENT_NAME: 2,
      PRIMARY_ADMIN_EMAIL: 3,
      BACKUP_ADMIN_EMAILS: 4,
      PRIMARY_FOLDER_ID: 5,
      ENVIRONMENT: 6,
      LIFECYCLE_STATUS: 7,
      FEATURE_FLAGS: 8,
      APPROVED_LIBRARY_VERSION: 9,
      INTAKE_DOMAIN: 10,
      MASTER_DATA_ID: 11,
      CONFIGS_ID: 12,
      EMAIL_SETTINGS_ID: 13,
      LOGS_ID: 14,
      SETUP_DATE: 15,
      LAST_ACTIVITY: 16,
      NOTES: 17
    }
  };
}
