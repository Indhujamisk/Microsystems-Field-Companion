import math
from typing import Optional
import httpx
from app.config import get_settings


def haversine_km(lat1: float, lon1: float, lat2: float, lon2: float) -> float:
    """Compute straight-line distance in km between two WGS84 coordinates."""
    r = 6371.0
    phi1 = math.radians(lat1)
    phi2 = math.radians(lat2)
    dphi = math.radians(lat2 - lat1)
    dlambda = math.radians(lon2 - lon1)
    a = math.sin(dphi / 2.0) ** 2 + math.cos(phi1) * math.cos(phi2) * math.sin(dlambda / 2.0) ** 2
    c = 2.0 * math.atan2(math.sqrt(a), math.sqrt(1.0 - a))
    return round(r * c, 2)


def simulated_start_near(lat: float, lng: float) -> tuple[float, float]:
    """Return a clearly-labelled simulated start point ~1.2 km SW of the first outlet."""
    return (round(lat - 0.0085, 6), round(lng - 0.0085, 6))


def nearest_neighbour_order(
    start_lat: float,
    start_lng: float,
    outlets: list[dict],
) -> list[dict]:
    """
    Order outlets with coordinates using a nearest-neighbour heuristic.
    Outlets missing coordinates are appended at the end without crashing.
    """
    with_coords = [o for o in outlets if o.get("latitude") is not None and o.get("longitude") is not None]
    without_coords = [o for o in outlets if o.get("latitude") is None or o.get("longitude") is None]

    ordered = []
    remaining = with_coords.copy()
    cur_lat, cur_lng = start_lat, start_lng

    while remaining:
        nearest_idx = min(
            range(len(remaining)),
            key=lambda i: haversine_km(cur_lat, cur_lng, remaining[i]["latitude"], remaining[i]["longitude"]),
        )
        nxt = remaining.pop(nearest_idx)
        leg = haversine_km(cur_lat, cur_lng, nxt["latitude"], nxt["longitude"])
        ordered.append({**nxt, "leg_distance_km": leg})
        cur_lat, cur_lng = nxt["latitude"], nxt["longitude"]

    for o in without_coords:
        ordered.append({**o, "leg_distance_km": None})

    return ordered


def compute_leg_distances(
    start_lat: float,
    start_lng: float,
    ordered_outlets: list[dict],
) -> tuple[list[dict], float]:
    """Compute sequential Haversine leg distances and total straight-line distance."""
    cur_lat, cur_lng = start_lat, start_lng
    total = 0.0
    result = []
    for o in ordered_outlets:
        lat, lng = o.get("latitude"), o.get("longitude")
        if lat is not None and lng is not None:
            leg = haversine_km(cur_lat, cur_lng, lat, lng)
            total += leg
            cur_lat, cur_lng = lat, lng
            result.append({**o, "leg_distance_km": leg})
        else:
            result.append({**o, "leg_distance_km": None})
    return result, round(total, 2)


async def fetch_osrm_route(
    start_lat: float,
    start_lng: float,
    ordered_outlets: list[dict],
) -> Optional[dict]:
    """
    Attempt to retrieve real road distance and route geometry from OSRM.
    Returns None cleanly if OSRM is unreachable, times out, or <1 outlet has coordinates.
    """
    waypoints = [(start_lat, start_lng)]
    for o in ordered_outlets:
        if o.get("latitude") is not None and o.get("longitude") is not None:
            waypoints.append((o["latitude"], o["longitude"]))
    if len(waypoints) < 2:
        return None

    coords_str = ";".join(f"{lng},{lat}" for lat, lng in waypoints)
    base_url = get_settings().OSRM_BASE_URL.rstrip("/")
    url = f"{base_url}/route/v1/driving/{coords_str}?overview=full&geometries=geojson&steps=false"

    try:
        async with httpx.AsyncClient(timeout=4.5) as client:
            resp = await client.get(url)
            if resp.status_code != 200:
                return None
            data = resp.json()
            if data.get("code") != "Ok" or not data.get("routes"):
                return None
            route = data["routes"][0]
            distance_km = round(route["distance"] / 1000.0, 2)
            duration_mins = round(route["duration"] / 60.0, 1)
            legs = [round(leg["distance"] / 1000.0, 2) for leg in route.get("legs", [])]
            # Convert GeoJSON [lng, lat] to Leaflet [lat, lng]
            raw_coords = route.get("geometry", {}).get("coordinates", [])
            leaflet_coords = [[c[1], c[0]] for c in raw_coords]
            return {
                "method": "osrm",
                "total_distance_km": distance_km,
                "estimated_drive_minutes": duration_mins,
                "leg_distances_km": legs,
                "geometry": leaflet_coords,
            }
    except Exception:
        return None
