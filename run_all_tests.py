#!/usr/bin/env python3
"""
Bookie Application - Complete Test Runner

Runs all unit tests, integration tests, and reports results.

Usage:
    python run_all_tests.py              # Run all tests
    python run_all_tests.py --unit       # Unit tests only
    python run_all_tests.py --integration # Integration tests only
"""

import subprocess
import sys
import os


def run_tests(test_type: str = "all") -> int:
    """Run the specified test suite and return the exit code."""
    
    base_dir = os.path.dirname(os.path.abspath(__file__))
    
    test_paths = []
    
    if test_type in ("all", "unit"):
        test_paths.extend([
            "catalogue/tests/",
            "discovery/tests/",
        ])
    
    if test_type in ("all", "integration"):
        test_paths.append("tests_end_to_end.py")
    
    if not test_paths:
        print("Error: Invalid test type. Use 'all', 'unit', or 'integration'.")
        return 1
    
    cmd = [sys.executable, "-m", "pytest", "-v", "--tb=short"] + test_paths
    
    print(f"{'=' * 70}")
    print(f"BOOKIE APP TEST SUITE")
    print(f"{'=' * 70}")
    print(f"Test type: {test_type}")
    print(f"Test paths: {test_paths}")
    print(f"{'=' * 70}\n")
    
    result = subprocess.run(cmd, cwd=base_dir)
    
    print(f"\n{'=' * 70}")
    if result.returncode == 0:
        print(f"ALL TESTS PASSED")
    else:
        print(f"SOME TESTS FAILED (exit code: {result.returncode})")
    print(f"{'=' * 70}")
    
    return result.returncode


if __name__ == "__main__":
    import argparse
    
    parser = argparse.ArgumentParser(description="Run Bookie test suite")
    parser.add_argument(
        "--type",
        choices=["all", "unit", "integration"],
        default="all",
        help="Type of tests to run (default: all)",
    )
    
    args = parser.parse_args()
    sys.exit(run_tests(args.type))
