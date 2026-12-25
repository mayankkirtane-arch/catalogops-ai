export type OnboardingState = {
  agency?:string; client?:string; clientName?:string; role?:string;
  hasCatalog:boolean; hasFeed:boolean; hasReport:boolean; hasConnection:boolean;
};

export function onboardingSteps(state:OnboardingState) {
  const canWrite=state.role==="owner"||state.role==="editor";
  const base=state.agency && state.client
    ? `/workspace?agency=${encodeURIComponent(state.agency)}&client=${encodeURIComponent(state.client)}` : "";
  const catalog=state.agency && state.client
    ? `/workspace/catalog?agency=${encodeURIComponent(state.agency)}&client=${encodeURIComponent(state.client)}` : "";
  return [
    {title:"Create or join an agency", done:Boolean(state.agency), href:"#agency-setup",
      description:"Create a shared agency or join one using an invitation code."},
    {title:"Add a client", done:Boolean(state.client), href:state.agency && canWrite?"#client-setup":"",
      description:"Create a client workspace for the store you manage."},
    {title:"Add a catalog draft", done:state.hasCatalog, href:canWrite?catalog:"",
      description:"Import a CSV or open the client catalog to prepare a draft."},
    {title:"Set up feed monitoring", done:state.hasFeed, href:canWrite&&base?base+"#monitoring":"",
      description:"Add a public HTTPS CSV feed and choose a check frequency."},
    {title:"Save a client report", done:state.hasReport, href:canWrite&&base?base+"#reports":"",
      description:"Run a feed audit or revision review and save it to the client."},
  ];
}
