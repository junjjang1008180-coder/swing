/** 시작하기 전에 불러온 정도를 막대로 보여준다. 끝나면 메뉴가 이 자리를 대신한다. */
export class LoadingScreen {
  private readonly message = document.createElement('div');
  private readonly bar = document.createElement('progress');

  constructor(root: HTMLElement) {
    root.replaceChildren(this.message, this.bar);
    this.show(0, 1);
  }

  show(done: number, total: number): void {
    this.bar.max = total;
    this.bar.value = done;
    this.message.textContent = `불러오는 중 ${Math.floor((done / total) * 100)}%`;
  }
}
