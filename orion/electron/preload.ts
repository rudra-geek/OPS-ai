import { contextBridge, ipcRenderer } from 'electron';

contextBridge.exposeInMainWorld('opsaiDesktop', {
  isElectron: true,
  launchPet: () => ipcRenderer.invoke('opsai:launch-pet'),
  closePet: () => ipcRenderer.invoke('opsai:close-pet'),
  resizePet: (width: number, height: number) =>
    ipcRenderer.invoke('opsai:resize-pet', width, height),
  movePet: (dx: number, dy: number) => ipcRenderer.send('opsai:move-pet', dx, dy),
  captureScreen: () => ipcRenderer.invoke('opsai:capture-screen'),
  runCommand: (command: string) => ipcRenderer.invoke('opsai:run-command', command),
});
