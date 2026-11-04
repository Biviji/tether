/** Explorer feature entry: load the file list from the PC and show it. */
import { fetchFiles } from "./api.js";
import { setListing, getProjectName } from "./store.js";
import { renderFileList } from "./components/FileList.js";
import { $ } from "../../shared/utils/dom.js";
import { toast } from "../../shared/components/Toast.js";

export async function loadFiles(api) {
  try {
    setListing(await fetchFiles(api));
    $("project-name").textContent = getProjectName();
    renderFileList();
  } catch (err) {
    toast(`Can't reach your PC: ${err.message}`, true);
  }
}

export { renderFileList };
