import { log } from 'console'
import { GraphCache } from './graph.cache'
import { hashSegments } from './hash.util'

export class DependencyGraph {
  constructor(private cache: GraphCache) {}

  build(segments: any[]) {
    const hash = hashSegments(segments)

    if (this.cache.isValid(hash)) {
      return
    }

    const graph = new Map<string, string[]>()
    const reverse = new Map<string, string[]>()

    for (const s of segments) {
      const deps = s.dependsOn || []

      graph.set(s.id, deps)

      for (const d of deps) {
        if (!reverse.has(d)) {
          reverse.set(d, [])
        }
        reverse.get(d)!.push(s.id)
      }
    }
    
    this.cache.set(hash, graph, reverse)
  }

  getAffected(segmentIds: string[]) {
    const reverse = this.cache.getReverse()

    const result = new Set<string>()
    const queue = [...segmentIds]

    while (queue.length) {
      const current = queue.shift()!

      const deps = reverse.get(current) || []

      for (const d of deps) {
        if (!result.has(d)) {
          result.add(d)
          queue.push(d)
        }
      }
    }

    return Array.from(result)
  }
}