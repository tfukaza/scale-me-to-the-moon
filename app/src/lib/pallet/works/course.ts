import { gradScenarios } from './grad-scenarios';
import { juniorScenarios } from './junior-scenarios';
import { compileScenarios } from './scenario';
import { upperScenarios } from './upper-scenarios';
import { workshopBoards } from './workshop-boards';
import { scaleCourse } from './scale-course';

import { shipyardCourse } from './shipyard-course';
import { nozzleReservations } from './nozzle-reservations';

export const scenarios = [...gradScenarios, ...juniorScenarios, ...upperScenarios, nozzleReservations, scaleCourse, shipyardCourse];
export const campaign = compileScenarios(scenarios, workshopBoards);
