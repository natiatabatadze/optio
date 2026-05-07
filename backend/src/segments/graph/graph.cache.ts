export class GraphCache {
  private segmentsHash = ''
  private graph: Map<string, string[]> = new Map()
  private reverse: Map<string, string[]> = new Map()

  isValid(hash: string) {
    return this.segmentsHash === hash
  }

  set(hash: string, graph: Map<string, string[]>, reverse: Map<string, string[]>) {
    this.segmentsHash = hash
    this.graph = graph
    this.reverse = reverse
  }

  getGraph() {
    return this.graph
  }

  getReverse() {
    return this.reverse
  }
}