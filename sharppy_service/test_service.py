#!/usr/bin/env python3
"""
Test script for SHARPpy sounding service.

Tests the /api/skewt and /api/sounding/hrrr endpoints with synthetic data.
Run with: python test_service.py
"""

import json
import sys
import os

# Add the service directory to path
sys.path.insert(0, os.path.dirname(__file__))

from app import app
from fastapi.testclient import TestClient

client = TestClient(app)

def test_health():
    """Test the health endpoint."""
    print("Testing /api/health...")
    response = client.get("/api/health")
    assert response.status_code == 200, f"Expected 200, got {response.status_code}"
    data = response.json()
    assert data["status"] == "ok", f"Expected status ok, got {data['status']}"
    print(f"  PASS: Health endpoint returns {data}")
    return True

def test_capabilities():
    """Test the capabilities endpoint."""
    print("Testing /api/capabilities...")
    response = client.get("/api/capabilities")
    assert response.status_code == 200, f"Expected 200, got {response.status_code}"
    data = response.json()
    assert "capabilities" in data, "Missing 'capabilities' key"
    assert "sharppy_available" in data, "Missing 'sharppy_available' key"
    print(f"  PASS: Capabilities endpoint returns {len(data['capabilities'])} capabilities")
    return True

def test_skewt_empty():
    """Test /api/skewt with empty levels - should return 400."""
    print("Testing /api/skewt with empty levels...")
    response = client.post("/api/skewt", json={"levels": []})
    assert response.status_code == 400, f"Expected 400, got {response.status_code}"
    print("  PASS: Empty levels correctly rejected")
    return True

def test_skewt_invalid():
    """Test /api/skewt with invalid data - should handle gracefully."""
    print("Testing /api/skewt with invalid data...")
    response = client.post("/api/skewt", json={
        "lat": 35.0,
        "lon": -97.0,
        "levels": [
            {"pressure": 1000, "tempC": 25.0, "dwpc": 15.0, "windDirDeg": 180, "windSpdKt": 10},
            {"pressure": 950, "tempC": 20.0, "dwpc": 12.0, "windDirDeg": 190, "windSpdKt": 15},
            {"pressure": 900, "tempC": 15.0, "dwpc": 8.0, "windDirDeg": 200, "windSpdKt": 20},
            {"pressure": 850, "tempC": 10.0, "dwpc": 5.0, "windDirDeg": 210, "windSpdKt": 25},
            {"pressure": 700, "tempC": -5.0, "dwpc": -10.0, "windDirDeg": 220, "windSpdKt": 40},
            {"pressure": 500, "tempC": -20.0, "dwpc": -30.0, "windDirDeg": 240, "windSpdKt": 60},
        ]
    })
    assert response.status_code == 200, f"Expected 200, got {response.status_code}"
    data = response.json()
    assert data["available"] == True, f"Expected available=True, got {data.get('available')}"
    assert data["parameters"] is not None, "Expected parameters to be populated"
    assert data["parameters"]["sbcape"] is not None, "Expected sbcape to be calculated"
    assert data["skewt"] is not None, "Expected skewt data"
    assert data["hodograph"] is not None, "Expected hodograph data"
    print(f"  PASS: Sounding analysis returned {data['parameters']}")
    return True

def test_skewt_missing_data():
    """Test /api/skewt with missing data - should handle gracefully."""
    print("Testing /api/skewt with missing data...")
    response = client.post("/api/skewt", json={
        "lat": 35.0,
        "lon": -97.0,
        "levels": [
            {"pressure": 1000, "tempC": None, "dwpc": None, "windDirDeg": None, "windSpdKt": None},
            {"pressure": 950, "tempC": 20.0, "dwpc": None, "windDirDeg": None, "windSpdKt": None},
        ]
    })
    # Should not crash - should return available=False or empty results
    assert response.status_code == 200, f"Expected 200, got {response.status_code}"
    data = response.json()
    print(f"  PASS: Missing data handled: available={data.get('available')}, error={data.get('error')}")
    return True

def test_hrrr_invalid_coords():
    """Test /api/sounding/hrrr with invalid coordinates."""
    print("Testing /api/sounding/hrrr with invalid coordinates...")
    response = client.get("/api/sounding/hrrr?lat=200&lon=-97.0&hour=1")
    assert response.status_code == 400, f"Expected 400, got {response.status_code}"
    print("  PASS: Invalid coordinates correctly rejected")
    return True

def test_hrrr_valid_request():
    """Test /api/sounding/hrrr with valid coordinates."""
    print("Testing /api/sounding/hrrr with valid coordinates...")
    response = client.get("/api/sounding/hrrr?lat=35.23&lon=-97.46&run=2026122112&hour=1")
    assert response.status_code == 200, f"Expected 200, got {response.status_code}"
    data = response.json()
    assert "available" in data, "Missing 'available' key"
    assert "source" in data, "Missing 'source' key"
    assert data["source"] == "HRRR", f"Expected source='HRRR', got '{data['source']}'"
    print(f"  PASS: HRRR request returned available={data['available']}, source={data['source']}")
    if not data["available"]:
        print(f"  Note: HRRR data unavailable - {data.get('error', 'unknown error')}")
    return True

if __name__ == "__main__":
    print("=" * 60)
    print("SHARPpy Service Test Suite")
    print("=" * 60)
    
    tests = [
        ("Health endpoint", test_health),
        ("Capabilities endpoint", test_capabilities),
        ("SkewT empty levels", test_skewt_empty),
        ("SkewT invalid data", test_skewt_invalid),
        ("SkewT missing data", test_skewt_missing_data),
        ("HRRR invalid coords", test_hrrr_invalid_coords),
        ("HRRR valid request", test_hrrr_valid_request),
    ]
    
    passed = 0
    failed = 0
    for name, test_func in tests:
        try:
            test_func()
            passed += 1
        except Exception as e:
            print(f"  FAIL: {test_func.__doc__ or name} - {e}")
            failed += 1
    
    print(f"\n{'=' * 60}")
    print(f"Results: {passed} passed, {failed} failed out of {passed + failed} tests")
    if failed > 0:
        sys.exit(1)
    else:
        print("All tests passed!")
        sys.exit(0)