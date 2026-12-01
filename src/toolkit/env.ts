/**
 * Standalone mode = the toolkit runs as a normal web page (for organisations that
 * block bookmarklets). It cannot read or write the ServiceNow tab; data is pasted in
 * and results are copied out.
 */
let standalone = false;
export const isStandalone = () => standalone;
export const setStandalone = (v: boolean) => {
  standalone = v;
};
