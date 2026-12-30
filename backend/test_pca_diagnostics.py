
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))

from services.pca_service import (
    calculate_correlation_matrix,
    calculate_matrix_inverse,
    calculate_matrix_determinant,
    calculate_vif,
    calculate_kmo,
)

from services.pca_service import (
    calculate_bartlett_test,
)

data = [
    [10, 20, 5],
    [12, 21, 7],
    [11, 19, 6],
    [15, 25, 8],
    [14, 23, 9],
    [9, 18, 4],
    [13, 22, 7],
    [16, 26, 10],
    [8, 17, 3],
    [17, 27, 11],
    [11, 20, 5],
    [14, 24, 8],
]

correlation = calculate_correlation_matrix(data)

print("\nCORRELATION MATRIX")
for row in correlation:
    print([round(value, 4) for value in row])

determinant = calculate_matrix_determinant(correlation)
print("\nDETERMINANT:", round(determinant, 8))

inverse = calculate_matrix_inverse(correlation)
print("\nINVERSE:")
for row in inverse:
    print([round(value, 4) for value in row])

print("\nVIF:")
print([round(value, 4) for value in calculate_vif(correlation)])

print("\nKMO:")
print(calculate_kmo(correlation))

print("\nBartlett's Test:")
print(calculate_bartlett_test(correlation, len(data)))