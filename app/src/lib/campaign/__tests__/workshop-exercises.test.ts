import { expect, it } from 'vitest';
import { guidedWorkshops } from '../workshop-progress';
import { workshopExercises } from '../workshop-exercises';
import { workshopLessons } from '../workshop-lessons';

it('gives every lesson in every listed New Grad workshop an interactive comparison', () => {
	for (const id of guidedWorkshops) {
		const lessons = workshopLessons[id] ?? [];
		const exercises = workshopExercises[id] ?? [];
		expect(lessons.length, id).toBeGreaterThan(0);
		expect(exercises, id).toHaveLength(lessons.length);
		for (const stage of exercises) {
			expect(stage.length, id).toBeGreaterThan(0);
			for (const exercise of stage) {
				expect(exercise.options.length, exercise.question).toBeGreaterThan(1);
				expect(new Set(exercise.options.map(option => option.result)).size).toBe(exercise.options.length);
			}
		}
	}
});
