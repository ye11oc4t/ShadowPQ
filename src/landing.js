const matrix = document.querySelector("#signature-matrix");

if (matrix) {
  const labels = ["01", "A7", "F2", "9C", "00", "D4", "B8", "3E"];
  for (let index = 0; index < 80; index += 1) {
    const cell = document.createElement("span");
    cell.textContent = labels[(index * 5 + 3) % labels.length];
    if ([12, 23, 36, 47, 58, 69].includes(index)) cell.className = "bound-cell";
    matrix.append(cell);
  }
}
