/** Loads 3Dmol.js, the same viewer library ORF Sorter ships (app/3Dmol-min.js). */
import molUrl from "../../../../app/3Dmol-min.js?url";

let loading: Promise<any> | null = null;

/** Loads 3Dmol.js once, when the first structure is shown. */
export function load3Dmol(): Promise<any> {
  const w = window as unknown as { $3Dmol?: any };
  if (w.$3Dmol) return Promise.resolve(w.$3Dmol);
  if (!loading) {
    loading = new Promise((resolve, reject) => {
      const s = document.createElement("script");
      s.src = molUrl;
      s.async = true;
      s.onload = () => (w.$3Dmol ? resolve(w.$3Dmol) : reject(new Error("The 3D viewer did not start.")));
      s.onerror = () => {
        loading = null;
        reject(new Error("Could not load the 3D viewer. Check your connection and try again."));
      };
      document.head.appendChild(s);
    });
  }
  return loading;
}
