// Closed rings in a local right-handed frame. Keep small stitched forms on
// their host bone and in the same primitive and atlas as the rest of the skin.
export function addPlushForm(mesh, joint, rows, segments, point, uv) {
  const base = mesh.position.length / 3;
  const index = (i, j) => {
    if (!i) return base;
    if (i === rows) return base + 1 + (rows - 1) * segments;
    return base + 1 + (i - 1) * segments + j % segments;
  };
  for (let i = 0; i <= rows; i++) {
    const t = i / rows;
    for (let j = 0; j < segments; j++) {
      const angle = 2 * Math.PI * j / segments;
      if (j === 0 || (i && i < rows)) {
        const p = point(t, angle);
        const normal = i === 0 || i === rows
          ? point(1, 0).sub(point(0, 0)).multiplyScalar(i ? 1 : -1)
          : point(t, angle + .001).sub(point(t, angle - .001))
            .cross(point(t + .001, angle).sub(point(t - .001, angle)));
        mesh.position.push(...p.toArray());
        mesh.normal.push(...normal.normalize().toArray());
        mesh.uv.push(...uv(t, angle));
        mesh.joints.push(joint, 0, 0, 0);
        mesh.weights.push(1, 0, 0, 0);
      }
      if (i === rows) continue;
      const a = index(i, j), b = index(i, j + 1);
      const c = index(i + 1, j + 1), d = index(i + 1, j);
      if (i) mesh.indices.push(a, b, c);
      if (i < rows - 1) mesh.indices.push(a, c, d);
    }
  }
}
