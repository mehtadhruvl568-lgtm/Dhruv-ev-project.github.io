                                                    

                                     
             
              
              
 

                                    
              
              
                
                     
 

                                   
                    
                       
                       
                           
                               
                                          
                                    
            
                                      
                                 
                                      
                               
                                     
                                
    
          
                 
                    
                        
    
 

                          
                   
                    
                       
                       
 

const RADIUS_METERS = 500;
const GRID_STEP_METERS = 100;
const KERNEL_SIGMA_METERS = 180;

function toRadians(value        ) {
  return value * Math.PI / 180;
}

function distanceMeters(lat1        , lng1        , lat2        , lng2        ) {
  const earthRadius = 6_371_000;
  const dLat = toRadians(lat2 - lat1);
  const dLng = toRadians(lng2 - lng1);
  const a = Math.sin(dLat / 2) ** 2
    + Math.cos(toRadians(lat1)) * Math.cos(toRadians(lat2)) * Math.sin(dLng / 2) ** 2;
  return earthRadius * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

function offsetCoordinate(lat        , lng        , eastMeters        , northMeters        )                   {
  const latOffset = northMeters / 111_320;
  const lngOffset = eastMeters / (111_320 * Math.cos(toRadians(lat)));
  return [lat + latOffset, lng + lngOffset];
}

function levelForScore(score        )              {
  if (score >= 71) return "high";
  if (score >= 31) return "medium";
  return "low";
}

function buildDemandPredictions(
  stations                      ,
  trafficPoints                  ,
)                     {
  const validTrafficPoints = trafficPoints.filter((point) => (
    Number.isFinite(point.latitude)
    && Number.isFinite(point.longitude)
    && Number.isFinite(point.dailyTraffic)
    && Number.isFinite(point.evPercentage)
  ));
  const maxTraffic = Math.max(1, ...validTrafficPoints.map((point) => point.dailyTraffic));
  const stationCells = stations.map((station) => {
    const nearbyTraffic = validTrafficPoints.filter((point) => (
      distanceMeters(station.lat, station.lng, point.latitude, point.longitude) <= RADIUS_METERS
    ));
    const cells                                                   = [];

    for (let north = -RADIUS_METERS; north <= RADIUS_METERS; north += GRID_STEP_METERS) {
      for (let east = -RADIUS_METERS; east <= RADIUS_METERS; east += GRID_STEP_METERS) {
        if (Math.hypot(north, east) > RADIUS_METERS) continue;
        const [lat, lng] = offsetCoordinate(station.lat, station.lng, east, north);
        const rawScore = nearbyTraffic.reduce((sum, point) => {
          const distance = distanceMeters(lat, lng, point.latitude, point.longitude);
          const trafficWeight = Math.sqrt(point.dailyTraffic / maxTraffic);
          const evWeight = 0.55 + Math.min(point.evPercentage, 10) / 20;
          const kernelWeight = Math.exp(-(distance ** 2) / (2 * KERNEL_SIGMA_METERS ** 2));
          return sum + trafficWeight * evWeight * kernelWeight;
        }, 0);
        cells.push({ lat, lng, rawScore });
      }
    }

    const topCells = [...cells].sort((a, b) => b.rawScore - a.rawScore).slice(0, 3);
    const stationRawScore = topCells.length
      ? topCells.reduce((sum, cell) => sum + cell.rawScore, 0) / topCells.length
      : 0;

    return { station, nearbyTraffic, cells, stationRawScore };
  });

  const globalRawMax = Math.max(0, ...stationCells.flatMap((entry) => (
    entry.cells.map((cell) => cell.rawScore)
  )));

  return stationCells.map(({ station, nearbyTraffic, cells, stationRawScore }) => {
    const toCell = (cell                                                )                    => {
      const score = globalRawMax > 0 ? Math.round((cell.rawScore / globalRawMax) * 100) : 0;
      return { lat: cell.lat, lng: cell.lng, score, level: levelForScore(score) };
    };
    const densityCells = cells.map(toCell);
    const highDensityRegions = densityCells.filter((cell) => cell.level === "high");
    const densityScore = globalRawMax > 0
      ? Math.round((stationRawScore / globalRawMax) * 100)
      : 0;

    return {
      stationId: station.id,
      radiusMeters: RADIUS_METERS,
      densityScore,
      demandLevel: levelForScore(densityScore),
      highDensityDetected: highDensityRegions.length > 0,
      highDensityRegions,
      densityCells,
      factors: {
        trafficPointsWithinRadius: nearbyTraffic.length,
        highestNearbyTraffic: nearbyTraffic.length
          ? Math.max(...nearbyTraffic.map((point) => point.dailyTraffic))
          : 0,
        averageNearbyEvPercentage: nearbyTraffic.length
          ? Math.round((nearbyTraffic.reduce((sum, point) => sum + point.evPercentage, 0) / nearbyTraffic.length) * 10) / 10
          : 0,
        nearbyStationCount: stations.filter((other) => (
          other.id !== station.id
          && distanceMeters(station.lat, station.lng, other.lat, other.lng) <= RADIUS_METERS
        )).length,
        historicalDemandAvailable: false,
        landUseDataAvailable: false,
      },
      model: {
        name: "Spatial kernel density",
        version: "traffic-telemetry-v1",
        explanation: "Scores 100m cells by nearby road traffic and EV share, weighted by distance, then normalizes against the current dataset.",
      },
    };
  });
}