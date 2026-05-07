export class GraphValidator {
  validate(segments: any[]) {
    this.checkFormat(segments)
    this.checkSelfDependency(segments)
    this.checkCycles(segments)
  }

  // 1. format validation
  private checkFormat(segments: any[]) {
    for (const s of segments) {
      if (!Array.isArray(s.dependsOn)) {
        throw new Error(`Segment ${s.id} dependsOn must be array`)
      }

      for (const dep of s.dependsOn) {
        if (typeof dep !== 'string') {
          throw new Error(`Invalid dependency in ${s.id}`)
        }
      }
    }
  }

  // 2. self dependency check
  private checkSelfDependency(segments: any[]) {
    for (const s of segments) {
      if (s.dependsOn.includes(s.id)) {
        throw new Error(`Self dependency detected: ${s.id}`)
      }
    }
  }

  // 3. cycle detection (DFS)
  private checkCycles(segments: any[]) {
    const graph = new Map<string, string[]>()

    for (const s of segments) {
      graph.set(s.id, s.dependsOn || [])
    }

    const visited = new Set<string>()
    const temp = new Set<string>()

    const dfs = (node: string) => {
      if (temp.has(node)) {
        throw new Error(`Cycle detected at ${node}`)
      }

      if (visited.has(node)) return

      temp.add(node)

      const deps = graph.get(node) || []

      for (const d of deps) {
        if (!graph.has(d)) {
          throw new Error(`Unknown dependency: ${d}`)
        }
        dfs(d)
      }

      temp.delete(node)
      visited.add(node)
    }

    for (const s of segments) {
      dfs(s.id)
    }
  }
}