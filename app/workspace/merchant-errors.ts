// Only documented, non-sensitive Merchant error identifiers may reach the UI.
export const merchantReasons:Record<string,string>={
  PERMISSION_DENIED_ADMIN:"Google says the signed-in user is not an administrator of this Merchant account.",
  PERMISSION_DENIED_ACCOUNT_ID:"Google denied access to this Merchant account ID.",
  PERMISSION_DENIED_DIRECT_USER:"Registration requires direct access to the Merchant account; check the account hierarchy.",
  PERMISSION_DENIED_NOT_ELIGIBLE_TO_USE_METHOD_TEST_ACCOUNT:"Google says this is a test account. Registration requires a production account.",
  PERMISSION_DENIED_NOT_ELIGIBLE_REQUIRES_STANDALONE_ACCOUNT:"Google requires a standalone account for this operation. Check the account structure.",
  PERMISSION_DENIED_NOT_ALLOWLISTED_TO_USE_API_FOR_PROJECT:"Enable the Merchant API in the OAuth client's Google Cloud project.",
  PERMISSION_DENIED_NOT_ALLOWLISTED_TO_USE_API_FOR_PROJECT_ID:"Enable the Merchant API in the OAuth client's Google Cloud project.",
  PERMISSION_DENIED_TO_REGISTER_GCP_WITH_SERVICE_ACCOUNT:"Google requires a human OAuth user for developer registration.",
  PERMISSION_DENIED_REGISTER_SHARED_GCP_ID:"Use an OAuth client from your own Google Cloud project.",
  GCP_NOT_REGISTERED:"This Cloud project is not registered with the Merchant account.",
  GCP_NOT_REGISTERED_NO_CONTACT:"The registration needs an API developer contact.",
  ALREADY_REGISTERED:"This Cloud project is already registered to a different Merchant account.",
  ALREADY_EXISTS:"Google reports an existing registration.",
  PERMISSION_DENIED:"Google denied registration. Check direct admin access and verified production website.",
  UNAUTHENTICATED:"Google could not authenticate the request.",
  INVALID_ARGUMENT:"Google rejected the registration details.",
  FAILED_PRECONDITION:"Google reports a missing registration prerequisite.",
  NOT_FOUND:"Google could not find this Merchant account.",
  RESOURCE_EXHAUSTED:"Google reports a request limit."
};
export function merchantReason(payload:unknown):string{
  const obj=(v:unknown):Record<string,unknown>=>v&&typeof v==="object"&&!Array.isArray(v)?v as Record<string,unknown>:{};
  const e=obj(obj(payload).error);
  const details=Array.isArray(e.details)?e.details:[];
  const candidates=[...details.map(d=>obj(d).reason)];
  const message=typeof e.message==="string"?e.message.slice(0,4096):"";
  const tokens=message.match(/\b[A-Z][A-Z0-9_]{3,100}\b/g)??[];
  for(const v of [...candidates,...tokens,e.status]){
    if(typeof v==="string"&&Object.hasOwn(merchantReasons,v))return v;
  }
  return "";
}
