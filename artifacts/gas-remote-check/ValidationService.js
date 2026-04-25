function validateRequiredFields(payload, fields) {
  fields.forEach(function(field) {
    if (payload[field] === undefined || payload[field] === null || String(payload[field]).trim() === '') {
      throw new Error('Missing required field: ' + field);
    }
  });
  return true;
}

function validateEmailAddress(email) {
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(email || '').trim())) throw new Error('Invalid email: ' + email);
  return true;
}

function validatePhoneNumber(phone) {
  var normalized = String(phone || '').replace(/\D/g, '');
  if (normalized.length < 10) throw new Error('Invalid phone: ' + phone);
  return true;
}

function validateReferrerRecord(record) {
  validateRequiredFields(record, ['Customer ID','First Name','Last Name','Email','Phone','Category']);
  validateEmailAddress(record['Email']);
  validatePhoneNumber(record['Phone']);
  return true;
}

function validateProspectSubmission(payload) {
  validateRequiredFields(payload, ['Prospect First Name','Prospect Last Name','Prospect Email','Prospect Phone','Property Address']);
  validateEmailAddress(payload['Prospect Email']);
  validatePhoneNumber(payload['Prospect Phone']);
  return true;
}
