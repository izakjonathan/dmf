export const modeKey = "stagebook-color-mode";

// Fixed script, run before paint. Only the two supported stored values are read.
export const themeSetup = `try{const m=localStorage.getItem("${modeKey}");if(m==="light"||m==="dark")document.documentElement.dataset.colorMode=m;}catch{}`;
