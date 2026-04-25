function getClientContext(clientId) {
  var record = getClientRegistryRecord(clientId);
  if (!record) throw new Error('Client not found: ' + clientId);
  return normalizeClientContext_(record);
}

function normalizeClientContext_(record) {
  var resolvedClientId = record.clientId || record.ClientID || record['Client ID'] || '';
  return {
    clientId: resolvedClientId,
    clientName: record.clientName || record.ClientName || record['Client Name'] || '',
    lifecycleStatus: record.lifecycleStatus || record['Lifecycle Status'] || '',
    primaryFolderId: record.primaryFolderId || record['Primary Folder ID'] || '',
    masterDataId: record.masterDataId || record['Master Data ID'] || '',
    configsId: record.configsId || record['Configs ID'] || '',
    emailSettingsId: record.emailSettingsId || record['Email Settings ID'] || '',
    logsId: record.logsId || record['Logs ID'] || '',
    adminEmail: record.primaryAdminEmail || record.adminEmail || record['Primary Admin Email'] || record['Admin Email'] || '',
    backupAdminEmails: record.backupAdminEmails || record['Backup Admin Emails'] || [],
    approvedLibraryVersion: record.approvedLibraryVersion || record['Approved Library Version'] || '',
    environment: record.environment || record['Environment'] || '',
    featureFlags: record.featureFlags || getAllowedFeatureFlags(resolvedClientId),
    intakeDomain: record.intakeDomain || record['Intake Domain'] || '',
    raw: record
  };
}

function requireClientContext(clientContext) {
  if (!clientContext || !clientContext.clientId) throw new Error('Missing clientContext.clientId');
  if (!clientContext.clientName) throw new Error('Missing clientContext.clientName');
  return clientContext;
}

function requireClientWorkspace(clientContext) {
  requireClientContext(clientContext);
  if (!clientContext.primaryFolderId) throw new Error('Missing client workspace folder ID for client: ' + clientContext.clientId);
  return clientContext;
}

function requireWorkbookIds(clientContext) {
  requireClientWorkspace(clientContext);
  ['masterDataId', 'configsId', 'emailSettingsId', 'logsId'].forEach(function(key) {
    if (!clientContext[key]) throw new Error('Missing ' + key + ' for client: ' + clientContext.clientId);
  });
  return clientContext;
}

function getActiveClientContexts() {
  var clients = getActiveClientsFromRegistry();
  return (clients || []).map(function(record) {
    return normalizeClientContext_(record);
  });
}
