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

/**
 * Hardware-only web page (hardware.html): only Hardware Forms plus settings, with language and
 * settings in the header. Used by app.html and hardware.html; toolkit.html keeps the full toolkit; the bookmarklet is not affected.
 */
let hwOnly = false;
export const hardwareOnly = () => standalone && hwOnly;
export const setHardwareOnly = (v: boolean) => {
  hwOnly = v;
};
