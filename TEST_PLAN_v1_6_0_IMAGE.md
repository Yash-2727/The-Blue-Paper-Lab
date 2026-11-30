# TBPL v1.6.0 image verification test plan

## Regression checks
1. Start backend using START_BACKEND_WINDOWS.bat.
2. Serve the project root on port 5500 and open the application.
3. Confirm all existing screens, chart profiles, sample fields and three replicate cards render.
4. Upload a clear upright strip to each replicate; confirm the existing seven-pad and orientation workflow still runs.
5. Analyse all three replicates; confirm colour matches, replicate summary, save record and HTML report still work.

## Manual marking safety checks
1. Upload a clear image where automatic pad detection fails but the image is in focus and correctly exposed.
2. Mark seven pad centres in the documented manufacturer order.
3. Confirm temporary click markers are removed before chart-based orientation comparison.
4. Confirm correct order can proceed to technician review and colour analysis.
5. Upload a severely blurred image and attempt manual marking. Expected: manual marking cannot bypass the quality gate.
6. Upload a very dark or overexposed image and attempt manual marking. Expected: analysis remains blocked with a retake message.
7. Confirm upside-down or uncertain orientation remains blocked until the existing orientation workflow is satisfied.

## Image cases to collect for future detector work
- Upright vertical strip; horizontal strip; 10–20 degree tilt; 180 degree reversal.
- Pale/near-white pads; coloured and patterned backgrounds; shadows; glare; blur.
- Six visible pads; partial occlusion; unrelated object with seven coloured regions.

## Release acceptance
- Existing UI and workflow are unchanged except for verification messages/behaviour.
- Existing colour matching and report generation remain operational.
- Manual pad marking cannot bypass the separate image-quality gate.
- Browser tests are recorded with actual images and browser/OS details before calling detection performance validated.
