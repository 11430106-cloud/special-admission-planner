export function downloadJson(raw: string, name: string) {
  const a = document.createElement('a'),
    u = URL.createObjectURL(new Blob([raw], { type: 'application/json' }));
  a.href = u;
  a.download = `${name}-${new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Taipei' }).format(new Date())}.json`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(u), 1000);
}
