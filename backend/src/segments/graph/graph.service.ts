import { Injectable } from '@nestjs/common'
import { DependencyGraph } from './dependency.graph'
import { GraphCache } from './graph.cache'
import { topoSort } from './toposort.util'
import { GraphValidator } from './graph.validator';

@Injectable()
export class GraphService {
  private graph: DependencyGraph;
  private validator = new GraphValidator();

  constructor(private cache: GraphCache) {
    this.graph = new DependencyGraph(cache)
  }

  build(segments: any[]) {
    this.validator.validate(segments)
    this.graph.build(segments)
  }

  getAffected(ids: string[]) {
    return this.graph.getAffected(ids)
  }

  getOrder(segments: any[]) {
    const graph = this.cache.getGraph()
    return topoSort(segments, graph)
  }
}