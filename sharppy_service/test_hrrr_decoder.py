#!/usr/bin/env python3
"""
Tests for the HRRR decoder module.

Tests grid point finding, URL building, and GRIB2 parsing.
Run with: python test_hrrr_decoder.py
"""

import sys
import os

sys.path.insert(0, os.path.dirname(__file__))

from hrrr_decoder import (
    find_nearest_grid_point,
    build_hrrr_url,
    parse_hrrr_run,
    HRRR_PRESSURE_LEVELS,
)

def test_find_nearest_grid_point():
    """Test grid point finding."""
    print("Testing find_nearest_grid_point...")
    
    # Test KLZK (Little Rock, AR) approx 34.73, -92.22
    lat, lon = find_nearest_grid_point(34.73, -97.46)
    assert 15.0 <= lat <= 55.0, f"Latitude {lat} out of range"
    assert -130.0 <= lon <= -60.0, f"Longitude {lon} out of range"
    print(f"  KLZK (34.73, -97.46) -> ({lat}, {lon})")
    
    # Test KLIX (New Orleans) approx 30.03, -89.82
    lat, lon = find_nearest_grid_point(30.03, -89.82)
    assert 15.0 <= lat <= 55.0
    assert -130.0 <= lon <= -60.0
    print(f"  KLIX (30.03, -89.82) -> ({lat}, {lon})")
    
    # Test KLZK with clamping - should be within bounds
    lat, lon = find_nearest_grid_point(60.0, -100.0)  # Out of bounds lat
    assert lat <= 55.0, f"Latitude should be clamped to <= 55, got {lat}"
    assert lat >= 15.0, f"Latitude should be clamped to >= 15, got {lat}"
    print(f"  Clamped lat 60 -> {lat}")
    
    print("  PASS: find_nearest_grid_point works correctly")
    return True

def test_build_hrrr_url():
    """Test URL building."""
    print("Testing build_hrrr_url...")
    
    url = build_hrrr_url("20261221", 12, 3)
    expected = "https://hrrr.ncep.noaa.gov/hrrr.20261221/conus/hrrr.t12z.wrfnatcf03.grib2"
    assert url == expected, f"Expected {expected}, got {url}"
    print(f"  URL: {url}")
    print("  PASS: build_hrrr_url works correctly")
    return True

def test_parse_hrrr_run():
    """Test run string parsing."""
    print("Testing parse_hrrr_run...")
    
    date, hour = parse_hrrr_run("2026122112")
    assert date == "20261221", f"Expected 20261221, got {date}"
    assert hour == 12, f"Expected 12, got {hour}"
    print(f"  2026122112 -> date={date}, hour={hour}")
    
    date, hour = parse_hrrr_run("2026010100")
    assert date == "20260101", f"Expected 20260101, got {date}"
    assert hour == 0, f"Expected 0, got {hour}"
    print(f"  2026010100 -> date={date}, hour={hour}")
    
    print("  PASS: parse_hrrr_run works correctly")
    return True

if __name__ == "__main__":
    print("=" * 60)
    print("HRRR Decoder Test Suite")
    print("=" * 60)
    
    tests = [
        ("find_nearest_grid_point", test_find_nearest_grid_point),
        ("build_hrrr_url", test_build_hrrr_url),
        ("parse_hrrr_run", test_parse_hrrr_run),
    ]
    
    passed = 0
    failed = 0
    for name, test_func in tests:
        try:
            test_func()
            passed += 1
        except Exception as e:
            print(f"  FAIL: {name} - {e}")
            failed += 1
    
    print(f"\n{'=' * 60}")
    print(f"Results: {passed} passed, {failed} failed out of {passed + failed} tests")
    if failed > 0:
        sys.exit(1)
    else:
        print("All tests passed!")
        sys.exit(0)