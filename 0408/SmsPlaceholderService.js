function getSmsFeatureState() {
  return { enabled: false, mode: 'placeholder' };
}

function validateSmsConfigPlaceholder() {
  return true;
}

function buildSmsSchemaPlaceholder() {
  return {
    provider: '',
    fromNumber: '',
    welcomeTemplate: '',
    followUp1Template: '',
    followUp2Template: ''
  };
}
