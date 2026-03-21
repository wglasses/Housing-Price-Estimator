# To run without using Docker

In a command prompt opened in the main project directory run `pip install -r requirements.txt`

Then run `py src/housing_pricing_estimator.py`

# To run with Docker

In a command prompt opened in the main project directory run `docker build --no-cache -t housing-pricing-estimator .`

Once complete run `docker run --rm housing-pricing-estimator`

**Takes about 15 minutes to create the docker build and about 30gbs of storage**