#!/usr/bin/env python3

import pandas as pd
from pathlib import Path
import numpy as np

# Paths
SCRIPT_DIR = Path(__file__).resolve().parent
DATA_PATH = SCRIPT_DIR / "redfin_monthly_data.csv"
OUTPUT_PATH = SCRIPT_DIR / "top_1000_cities_prices.csv"

def load_and_process_data():
    """Load Redfin data and process for city analysis."""
    df = pd.read_csv(DATA_PATH)
    
    # Normalize column names
    df.columns = [col.strip().lower() for col in df.columns]
    
    # Convert necessary columns
    df['period_begin'] = pd.to_datetime(df['period_begin'])
    df['median_sale_price'] = pd.to_numeric(df['median_sale_price'], errors='coerce')
    df['homes_sold'] = pd.to_numeric(df['homes_sold'], errors='coerce')
    
    # Drop rows with missing key data
    df = df.dropna(subset=['city', 'state_code', 'median_sale_price'])
    
    return df

def get_top_cities_data(df, top_n=1000):
    """Get top cities by data volume and calculate price statistics."""
    
    # Group by city and state to get metrics
    city_stats = df.groupby(['city', 'state_code']).agg({
        'median_sale_price': ['count', 'mean', 'median', 'min', 'max', 'std'],
        'homes_sold': ['sum', 'mean'],
        'period_begin': ['min', 'max']
    }).reset_index()
    
    # Flatten column names
    city_stats.columns = [
        'city', 'state_code',
        'record_count', 'avg_price', 'median_price', 'min_price', 'max_price', 'price_std',
        'total_homes_sold', 'avg_homes_sold_per_month',
        'first_date', 'last_date'
    ]
    
    # Sort by record count (data volume) to get most "popular" cities
    city_stats = city_stats.sort_values('record_count', ascending=False)
    
    # Take top N cities
    top_cities = city_stats.head(top_n).copy()
    
    # Format prices as currency
    price_cols = ['avg_price', 'median_price', 'min_price', 'max_price', 'price_std']
    for col in price_cols:
        top_cities[col] = top_cities[col].round(2)
    
    # Calculate price range
    top_cities['price_range'] = top_cities['max_price'] - top_cities['min_price']
    
    # Sort by average price for final output
    top_cities = top_cities.sort_values('avg_price', ascending=False).reset_index(drop=True)
    
    return top_cities

def analyze_price_trends(df, top_cities_df):
    """Analyze price trends for top cities."""
    trends = []
    
    for _, city_row in top_cities_df.iterrows():
        city = city_row['city']
        state = city_row['state_code']
        
        # Get city data
        city_data = df[(df['city'] == city) & (df['state_code'] == state)].copy()
        city_data = city_data.sort_values('period_begin')
        
        if len(city_data) >= 2:
            # Calculate year-over-year growth
            city_data['year'] = city_data['period_begin'].dt.year
            yearly_avg = city_data.groupby('year')['median_sale_price'].mean()
            
            if len(yearly_avg) >= 2:
                recent_years = yearly_avg.tail(2)
                if len(recent_years) == 2:
                    growth_rate = ((recent_years.iloc[1] - recent_years.iloc[0]) / recent_years.iloc[0]) * 100
                else:
                    growth_rate = 0
            else:
                growth_rate = 0
            
            # Calculate volatility (coefficient of variation)
            volatility = (city_data['median_sale_price'].std() / city_data['median_sale_price'].mean()) * 100
        else:
            growth_rate = 0
            volatility = 0
        
        trends.append({
            'city': city,
            'state_code': state,
            'avg_price': city_row['avg_price'],
            'yoy_growth_pct': round(growth_rate, 2),
            'volatility_pct': round(volatility, 2),
            'data_points': city_row['record_count']
        })
    
    return pd.DataFrame(trends)

def main():
    print("Loading and processing Redfin housing data...")
    df = load_and_process_data()
    
    print(f"Total records: {len(df):,}")
    print(f"Unique cities: {df[['city', 'state_code']].drop_duplicates().shape[0]}")
    
    print("\nAnalyzing top 1000 cities by data volume...")
    top_cities = get_top_cities_data(df, top_n=1000)
    
    print(f"\nTop 10 cities by average home price:")
    top_10 = top_cities.head(10)[['city', 'state_code', 'avg_price', 'record_count', 'total_homes_sold']]
    for _, row in top_10.iterrows():
        print(f"  {row['city']}, {row['state_code']}: ${row['avg_price']:,.0f} "
              f"({row['record_count']} records, {row['total_homes_sold']:,.0f} homes sold)")
    
    print("\nAnalyzing price trends...")
    trends_df = analyze_price_trends(df, top_cities)
    
    print("\nTop 10 cities by price growth:")
    growth_top = trends_df.sort_values('yoy_growth_pct', ascending=False).head(10)
    for _, row in growth_top.iterrows():
        print(f"  {row['city']}, {row['state_code']}: {row['yoy_growth_pct']:+.1f}% growth "
              f"(avg price: ${row['avg_price']:,.0f})")
    
    # Save results
    print(f"\nSaving detailed results to {OUTPUT_PATH}")
    top_cities.to_csv(OUTPUT_PATH, index=False)
    
    print("\nSummary statistics for top 1000 cities:")
    print(f"  Average home price: ${top_cities['avg_price'].mean():,.0f}")
    print(f"  Median home price: ${top_cities['median_price'].median():,.0f}")
    print(f"  Price range: ${top_cities['min_price'].min():,.0f} - ${top_cities['max_price'].max():,.0f}")
    print(f"  Total homes sold: {top_cities['total_homes_sold'].sum():,.0f}")
    
    return top_cities, trends_df

if __name__ == "__main__":
    top_cities, trends = main()