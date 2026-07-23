# Moonlight Simulator

A Flask backend and responsive frontend for configuring and running an accelerated lunar-light schedule. The backend defaults to **mock hardware**, so the complete website can be tested safely on any computer before connecting a Raspberry Pi.

## Included features

- Adjustable simulated-day length, lunar-schedule length, starting phase, brightness, and transition style
- Background simulation loop with start, pause, stop, and reset controls
- Live phase, illumination, servo-target, brightness, and progress state
- SQLite configuration persistence and bounded state history
- Schedule prediction endpoint
- Optional Raspberry Pi servo and PWM light control through `gpiozero`
- Prometheus `/metrics` endpoint for Grafana monitoring
- `/health` endpoint for deployment checks

## 1. Install and run on a computer

Python 3.10 or newer is recommended.

```bash
cd moonlight-dashboard
python -m venv .venv
```

Activate the virtual environment:

**Windows PowerShell**

```powershell
.venv\Scripts\Activate.ps1
```

**macOS or Linux**

```bash
source .venv/bin/activate
```

Install and start:

```bash
python -m pip install -r requirements.txt
python app.py
```

Open:

```text
http://localhost:5000
```

The dashboard will communicate with the Flask backend automatically. Settings are stored in `moonlight_simulator.db` and survive restarts.

## 2. Raspberry Pi hardware mode

Install the Pi dependencies:

```bash
python -m pip install -r requirements-pi.txt
```

Default GPIO pins:

- Servo signal: GPIO 18
- PWM light signal: GPIO 13

Start hardware mode:

```bash
MOONLIGHT_HARDWARE=raspberry-pi python app.py
```

Override pins when needed:

```bash
MOONLIGHT_HARDWARE=raspberry-pi \
MOONLIGHT_SERVO_PIN=18 \
MOONLIGHT_LIGHT_PIN=13 \
python app.py
```

Use a separate power supply for a servo when appropriate, join the grounds, and verify the pulse-width and mechanical angle limits before attaching the arm.

## API endpoints

| Method | Endpoint | Purpose |
|---|---|---|
| `GET` | `/api/config` | Read saved configuration |
| `POST` | `/api/config` | Validate, save, and apply configuration |
| `GET` | `/api/state` | Read current live simulation state |
| `GET` | `/api/prediction?points=120` | Generate a predicted schedule |
| `GET` | `/api/history?limit=300` | Read stored state samples |
| `POST` | `/api/experiment/start` | Start or resume simulation |
| `POST` | `/api/experiment/pause` | Pause and hold the current output |
| `POST` | `/api/experiment/stop` | Turn off the light and move to the safe servo angle |
| `POST` | `/api/experiment/reset` | Return to the configured starting phase |
| `GET` | `/health` | Deployment and service health check |
| `GET` | `/metrics` | Prometheus metrics for Grafana |

Example configuration request:

```json
{
  "simulated_day_length_hours": 12,
  "lunar_schedule_length_days": 14,
  "starting_phase": "full",
  "maximum_brightness_percent": 80,
  "transition_style": "smooth"
}
```

## Environment variables

| Variable | Default | Description |
|---|---:|---|
| `MOONLIGHT_HOST` | `0.0.0.0` | Flask bind address |
| `MOONLIGHT_PORT` | `5000` | Flask port |
| `MOONLIGHT_DATABASE` | project-local DB | SQLite database path |
| `MOONLIGHT_HARDWARE` | `mock` | Use `raspberry-pi` for GPIO mode |
| `MOONLIGHT_SERVO_PIN` | `18` | Servo GPIO pin |
| `MOONLIGHT_LIGHT_PIN` | `13` | PWM light GPIO pin |
| `MOONLIGHT_SERVO_MIN_PULSE` | `0.0005` | Servo minimum pulse width |
| `MOONLIGHT_SERVO_MAX_PULSE` | `0.0025` | Servo maximum pulse width |
| `FLASK_DEBUG` | `0` | Set to `1` for local debugging |
| `LOG_LEVEL` | `INFO` | Python logging level |

## Grafana and Prometheus

Configure Prometheus to scrape the backend:

```yaml
scrape_configs:
  - job_name: moonlight-simulator
    scrape_interval: 5s
    static_configs:
      - targets: ["raspberry-pi-hostname:5000"]
```

Useful metrics include:

- `moon_sim_phase_fraction`
- `moon_sim_illumination_percent`
- `moon_sim_servo_target_degrees`
- `moon_sim_target_brightness_percent`
- `moon_sim_schedule_progress_percent`
- `moon_sim_control_loop_duration_seconds`
- `moon_sim_control_errors_total`
- `moon_sim_api_requests_total`

## Production notes

Run only one application worker because each process would otherwise create its own simulation loop and compete for the same hardware. Keep the dashboard on a trusted local network or add authentication and HTTPS before exposing it to the public internet.
