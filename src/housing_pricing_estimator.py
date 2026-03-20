import numpy as np
import torch

from darts import TimeSeries
from darts.models.forecasting.dlinear import DLinearModel


if __name__ == "__main__":
    torch.manual_seed(0)
    np.random.seed(0)

    # Data set is numbers 1 to 49. DLinear should predict the next value to be 50
    values = np.arange(1, 49, dtype=np.float32)
    series = TimeSeries.from_values(values)

    model = DLinearModel(
        input_chunk_length=12,
        output_chunk_length=1,
        kernel_size=3,
        const_init=True,
        n_epochs=300,
        batch_size=16,
        random_state=0,
    )

    model.fit(series, verbose=False)
    forecast = model.predict(n=1)

    pred = float(forecast.values().squeeze())
    
    print("Predicted next:", pred)
    print("Expected next: 50.0")