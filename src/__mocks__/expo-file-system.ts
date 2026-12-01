export class Directory {
  uri: string;
  constructor(...parts: (string | { uri: string })[]) {
    this.uri = parts.map((p) => (typeof p === 'string' ? p : p.uri)).join('/');
  }
  create() {}
}

export class File {
  uri: string;
  exists = false;
  size = 0;
  constructor(...parts: (string | { uri: string })[]) {
    this.uri = parts.map((p) => (typeof p === 'string' ? p : p.uri)).join('/');
  }
  create() {
    this.exists = true;
  }
  async copy() {}
  delete() {
    this.exists = false;
  }
  async bytes() {
    return new Uint8Array();
  }
  async write() {
    this.exists = true;
  }
  async base64() {
    return '';
  }
}

export const Paths = {
  document: 'file:///mock-document',
  cache: 'file:///mock-cache',
};
