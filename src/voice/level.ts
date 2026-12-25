/** 虛擬或關掉的麥克風是全零；真的麥克風再安靜也有底噪 */
export const DEAD = -90;

/** 分辨有沒有在講話：比最近的底噪大聲才算 */
export function speechGate() {
  let floor = 0;
  return (level: number) => {
    // 收音剛開始的全零不能當底噪
    if (level > DEAD) floor = Math.min(floor + 0.05, level);
    return level > Math.max(floor + 10, -65);
  };
}
