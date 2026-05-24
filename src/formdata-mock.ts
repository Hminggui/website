export const FormData = typeof window !== 'undefined' ? window.FormData : null;
export const File = typeof window !== 'undefined' ? window.File : null;
export function formDataToBlob() { return new Blob(); }
