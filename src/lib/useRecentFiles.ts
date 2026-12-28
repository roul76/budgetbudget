import { useEffect, useState } from 'react';
import { ipcRenderer } from 'electron';
import getSharedSettings, { RecentFile } from './getSharedSettings';

export function useRecentFiles() {
  const [recentFiles, setRecentFiles] = useState<RecentFile[]>(() =>
    getSharedSettings().getRecentFiles(),
  );
  useEffect(() => {
    let active = true;
    const refresh = () => {
      ipcRenderer
        .invoke('GET_RECENT_FILES')
        .then((files: RecentFile[]) => {
          if (active && Array.isArray(files)) {
            setRecentFiles(files);
          }
        })
        .catch(() => {});
    };
    refresh();
    ipcRenderer.on('UPDATE_RECENT_FILES', refresh);
    return () => {
      active = false;
      ipcRenderer.off('UPDATE_RECENT_FILES', refresh);
    };
  }, []);

  return recentFiles;
}
