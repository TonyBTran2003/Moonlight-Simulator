from pathlib import Path
import threading
import time

from flask import Flask, jsonify, request, send_from_directory

BASE_DIR = Path(__file__).resolve().parent
app = Flask(__name__)

SECONDS_PER_DAY = 24 * 60 * 60
SAFE_SERVO_ANGLE = 90.0


def parse_time_24h(value):
    """Convert HH:MM or HH:MM:SS into seconds since midnight."""
    if not isinstance(value, str):
        raise ValueError("Simulated time must use HH:MM format.")

    parts = value.strip().split(":")
    if len(parts) not in (2, 3):
        raise ValueError("Simulated time must use HH:MM format.")

    try:
        hour = int(parts[0])
        minute = int(parts[1])
        second = int(parts[2]) if len(parts) == 3 else 0
    except ValueError:
        raise ValueError("Simulated time must contain numbers only.")

    if not 0 <= hour <= 23 or not 0 <= minute <= 59 or not 0 <= second <= 59:
        raise ValueError("Simulated time must be between 00:00 and 23:59.")

    return hour * 3600 + minute * 60 + second


def format_time_24h(total_seconds):
    total_seconds = int(total_seconds) % SECONDS_PER_DAY
    hour, remainder = divmod(total_seconds, 3600)
    minute, second = divmod(remainder, 60)
    return "{:02d}:{:02d}:{:02d}".format(hour, minute, second)


def servo_angle_for_time(total_seconds):
    """Map one simulated day linearly onto the arm's 0-180 degree range.

    00:00 -> 0 degrees
    12:00 -> 90 degrees, directly above the tank
    24:00 -> 180 degrees
    """
    fraction_of_day = (float(total_seconds) % SECONDS_PER_DAY) / SECONDS_PER_DAY
    return max(0.0, min(180.0, fraction_of_day * 180.0))


class SimulatorState(object):
    def __init__(self):
        self.lock = threading.RLock()
        self.status = "ready"
        self.config = {
            "simulated_day_length_hours": 24.0,
            "simulated_day_length_minutes": 10.0,
            "admin_testing_enabled": False,
            "lunar_schedule_length_days": 29.5,
            "starting_phase": "full",
            "simulated_start_time": "18:00",
            "maximum_brightness_percent": 100,
            "transition_style": "smooth",
        }
        self.simulated_seconds = parse_time_24h(self.config["simulated_start_time"])
        self.anchor_simulated_seconds = self.simulated_seconds
        self.anchor_real_time = time.monotonic()

    def _real_seconds_per_simulated_day(self):
        if self.config["admin_testing_enabled"]:
            return self.config["simulated_day_length_minutes"] * 60.0
        return self.config["simulated_day_length_hours"] * 3600.0

    def _current_seconds_unlocked(self):
        if self.status != "running":
            return self.simulated_seconds % SECONDS_PER_DAY

        real_elapsed = max(0.0, time.monotonic() - self.anchor_real_time)
        day_duration = max(1.0, self._real_seconds_per_simulated_day())
        simulated_elapsed = real_elapsed * (SECONDS_PER_DAY / day_duration)
        return (self.anchor_simulated_seconds + simulated_elapsed) % SECONDS_PER_DAY

    def snapshot(self):
        with self.lock:
            current_seconds = self._current_seconds_unlocked()
            angle = SAFE_SERVO_ANGLE if self.status == "stopped" else servo_angle_for_time(current_seconds)
            return {
                "status": self.status,
                "config": dict(self.config),
                "simulated_time": format_time_24h(current_seconds),
                "simulated_seconds": round(current_seconds, 3),
                "servo_target_degrees": round(angle, 2),
                "servo_reference": {
                    "left_side": 0,
                    "above_tank": 90,
                    "right_side": 180,
                },
            }

    def update_config(self, data):
        with self.lock:
            was_running = self.status == "running"
            current_seconds = self._current_seconds_unlocked()

            if "admin_testing_enabled" in data:
                self.config["admin_testing_enabled"] = bool(data["admin_testing_enabled"])

            if "simulated_day_length_hours" in data:
                value = float(data["simulated_day_length_hours"])
                if not 1 <= value <= 48:
                    raise ValueError("Normal simulated day length must be 1-48 hours.")
                self.config["simulated_day_length_hours"] = value

            if "simulated_day_length_minutes" in data:
                value = float(data["simulated_day_length_minutes"])
                if not 1 <= value <= 60:
                    raise ValueError("Admin test day length must be 1-60 minutes.")
                self.config["simulated_day_length_minutes"] = value

            if "lunar_schedule_length_days" in data:
                value = float(data["lunar_schedule_length_days"])
                if not 1 <= value <= 60:
                    raise ValueError("Lunar schedule length must be 1-60 days.")
                self.config["lunar_schedule_length_days"] = value

            if "starting_phase" in data:
                allowed_phases = {
                    "new", "waxing-crescent", "first-quarter",
                    "full", "last-quarter", "waning-crescent",
                }
                value = str(data["starting_phase"])
                if value not in allowed_phases:
                    raise ValueError("Unknown starting moon phase.")
                self.config["starting_phase"] = value

            if "maximum_brightness_percent" in data:
                value = int(data["maximum_brightness_percent"])
                if not 0 <= value <= 100:
                    raise ValueError("Maximum brightness must be 0-100 percent.")
                self.config["maximum_brightness_percent"] = value

            if "transition_style" in data:
                value = str(data["transition_style"])
                if value not in {"smooth", "stepped", "instant"}:
                    raise ValueError("Unknown transition style.")
                self.config["transition_style"] = value

            if "simulated_start_time" in data:
                start_time = str(data["simulated_start_time"])
                current_seconds = parse_time_24h(start_time)
                self.config["simulated_start_time"] = start_time[:5]

            self.simulated_seconds = current_seconds
            self.anchor_simulated_seconds = current_seconds
            self.anchor_real_time = time.monotonic()
            if was_running:
                self.status = "running"

    def start(self):
        with self.lock:
            if self.status != "running":
                self.anchor_simulated_seconds = self.simulated_seconds
                self.anchor_real_time = time.monotonic()
                self.status = "running"

    def pause(self):
        with self.lock:
            self.simulated_seconds = self._current_seconds_unlocked()
            self.anchor_simulated_seconds = self.simulated_seconds
            self.anchor_real_time = time.monotonic()
            self.status = "paused"

    def stop(self):
        with self.lock:
            self.simulated_seconds = self._current_seconds_unlocked()
            self.anchor_simulated_seconds = self.simulated_seconds
            self.anchor_real_time = time.monotonic()
            self.status = "stopped"

    def reset(self):
        with self.lock:
            self.simulated_seconds = parse_time_24h(self.config["simulated_start_time"])
            self.anchor_simulated_seconds = self.simulated_seconds
            self.anchor_real_time = time.monotonic()
            self.status = "ready"


simulator = SimulatorState()


@app.get("/")
def index():
    return send_from_directory(BASE_DIR, "index.html")


@app.get("/styles.css")
def styles():
    return send_from_directory(BASE_DIR, "styles.css")


@app.get("/app.js")
def javascript():
    return send_from_directory(BASE_DIR, "app.js")


@app.get("/api/state")
def get_state():
    return jsonify(simulator.snapshot())


@app.post("/api/config")
def update_config():
    data = request.get_json(silent=True) or {}
    try:
        simulator.update_config(data)
    except (TypeError, ValueError) as error:
        return jsonify({"error": str(error)}), 400
    return jsonify({"message": "Configuration saved", **simulator.snapshot()})


@app.post("/api/experiment/start")
def start_experiment():
    simulator.start()
    return jsonify({"message": "Simulation started", **simulator.snapshot()})


@app.post("/api/experiment/pause")
def pause_experiment():
    simulator.pause()
    return jsonify({"message": "Simulation paused", **simulator.snapshot()})


@app.post("/api/experiment/stop")
def stop_experiment():
    simulator.stop()
    return jsonify({"message": "Simulation stopped safely", **simulator.snapshot()})


@app.post("/api/experiment/reset")
def reset_experiment():
    simulator.reset()
    return jsonify({"message": "Simulation reset", **simulator.snapshot()})


@app.get("/health")
def health():
    return jsonify({"status": "ok", "simulator_status": simulator.snapshot()["status"]})


if __name__ == "__main__":
    app.run(host="0.0.0.0", port=5000, debug=True, threaded=True)
