function getScriptProperty(key) {
  return PropertiesService.getScriptProperties().getProperty(key);
}

function setScriptProperty(key, value) {
  PropertiesService.getScriptProperties().setProperty(key, value);
}

function setScriptPropertiesMap(map) {
  PropertiesService.getScriptProperties().setProperties(map, false);
}

function getRequiredProperty(key) {
  var value = getScriptProperty(key);
  if (!value) throw new Error('Missing required script property: ' + key);
  return value;
}

function clearClientRuntimeProperties() {
  var protect = ['MASTER_REGISTRY_ID', 'ONBOARDING_ROOT_FOLDER_ID', 'ENVIRONMENT', 'APPROVED_LIBRARY_VERSION'];
  var keys = Object.keys(getScriptPropertyKeys());
  var props = PropertiesService.getScriptProperties();
  keys.forEach(function(k) {
    var realKey = getScriptPropertyKeys()[k];
    if (protect.indexOf(realKey) === -1) {
      props.deleteProperty(realKey);
    }
  });
}

function setRuntimeIds(runtimeIds) {
  setScriptPropertiesMap(runtimeIds);
}
